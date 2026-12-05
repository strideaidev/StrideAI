// Azure DevOps Analytics (OData), read-only. History questions (how things looked on many days, every state change of many
// items) take one query here instead of one REST call per day or per item. Analytics can be missing, switched off, a few
// minutes behind, or closed to the person (Stakeholder access), so every caller keeps its REST path and falls back to it.
import { AdoProject, adoEnvironment, collectionUrl, fetchOk, organizationName } from "./core";

const VERSIONS = ["v4.0-preview", "v3.0-preview"];
const MAX_PAGES = 20;
/** Items per query when filtering by id, so the address stays short on servers with small URL limits. */
export const ANALYTICS_ID_CHUNK = 100;

/** Projects where Analytics failed in this page; they use REST until the page reloads. */
const unavailable = new Map<string, string>();
const workingVersion = new Map<string, string>();

/** The OData root for the project: analytics.dev.azure.com on Azure DevOps Services, the collection itself on Server. */
export function analyticsRoot(project: AdoProject, version = VERSIONS[0]): string {
  const projectId = encodeURIComponent(project.id);
  if (adoEnvironment().hosted) {
    const organization = organizationName(project.collectionUri);
    return `https://analytics.dev.azure.com/${encodeURIComponent(organization)}/${projectId}/_odata/${version}/`;
  }
  return `${collectionUrl(project)}${projectId}/_odata/${version}/`;
}

/** Why Analytics is not used in this page, if it failed before. */
export function analyticsProblem(project: AdoProject): string | undefined {
  return unavailable.get(project.id);
}

/** An OData string literal. */
export function odataString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** "Name in ('a','b')", or undefined for an empty list. */
export function odataIn(name: string, values: readonly (string | number)[]): string | undefined {
  if (!values.length) return undefined;
  return `${name} in (${values.map((value) => (typeof value === "number" ? String(value) : odataString(value))).join(",")})`;
}

/** Analytics' date key for a YYYY-MM-DD day: 2026-12-05 is 20261205. */
export function dateKey(day: string): number {
  return Number(day.replace(/-/g, ""));
}

/** DateSK eq a or DateSK eq b … ("in" is refused on this nullable key). */
export function dateKeyFilter(keys: readonly number[]): string {
  return `(${[...new Set(keys)].map((key) => `DateSK eq ${key}`).join(" or ")})`;
}

/** Analytics' property for a number field used as size, or undefined when Analytics names it differently. */
export function analyticsSizeProperty(referenceName: string | undefined): string | undefined {
  switch ((referenceName || "").toLowerCase()) {
    case "microsoft.vsts.scheduling.storypoints":
      return "StoryPoints";
    case "microsoft.vsts.scheduling.effort":
      return "Effort";
    case "microsoft.vsts.scheduling.size":
      return "Size";
    default:
      return undefined;
  }
}

async function readPages<T>(firstUrl: string): Promise<T[]> {
  const rows: T[] = [];
  let url: string | undefined = firstUrl;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const response = await fetchOk(url, { headers: { Accept: "application/json;odata.metadata=none" } });
    const body = (await response.json()) as { value?: T[]; "@odata.nextLink"?: string };
    rows.push(...(body.value || []));
    url = body["@odata.nextLink"];
  }
  if (url) throw new Error("Analytics returned more rows than StrideAI reads at once.");
  return rows;
}

/**
 * Runs an OData query ("EntitySet?$apply=…") and returns all its rows. Throws when Analytics can't answer; the first
 * failure marks Analytics unavailable for the project in this page, so later calls go straight to the REST fallback.
 */
export async function analyticsQuery<T>(project: AdoProject, query: string): Promise<T[]> {
  const known = unavailable.get(project.id);
  if (known) throw new Error(known);
  const versions = workingVersion.has(project.id) ? [workingVersion.get(project.id)!] : VERSIONS;
  let lastError: unknown;
  for (const version of versions) {
    try {
      const rows = await readPages<T>(`${analyticsRoot(project, version)}${query}`);
      workingVersion.set(project.id, version);
      return rows;
    } catch (error) {
      lastError = error;
      // Only a missing version is worth another try; anything else (no access, switched off) won't change.
      if (!/\((400|404)\)/.test(String((error as Error)?.message))) break;
    }
  }
  const message = `Analytics is not available: ${(lastError as Error)?.message || String(lastError)}`;
  unavailable.set(project.id, message);
  throw new Error(message);
}

/** Runs one query per chunk of ids and joins the rows; `build` gets the "WorkItemId in (…)" filter for its chunk. */
export async function analyticsByIds<T>(project: AdoProject, ids: readonly number[], build: (idFilter: string) => string): Promise<T[]> {
  const rows: T[] = [];
  for (let index = 0; index < ids.length; index += ANALYTICS_ID_CHUNK) {
    rows.push(...(await analyticsQuery<T>(project, build(odataIn("WorkItemId", ids.slice(index, index + ANALYTICS_ID_CHUNK))!))));
  }
  return rows;
}

/** For tests: forget what this page learned about Analytics. */
export function resetAnalyticsState(): void {
  unavailable.clear();
  workingVersion.clear();
}
