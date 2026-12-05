import * as SDK from "azure-devops-extension-sdk";
import { markStart } from "../startTimes";
import { CommonServiceIds, ILocationService, IProjectPageService } from "../hostServices";
import { errorText } from "../../lib/errors";

export interface AdoProject {
  id: string;
  name: string;
  collectionUri: string;
}

export interface WorkItem {
  id: number;
  rev: number;
  url: string;
  fields: Record<string, unknown>;
  relations?: WorkItemRelation[];
}

export interface WorkItemRelation {
  rel: string;
  url: string;
  attributes?: Record<string, unknown>;
}

export interface AdoTeam {
  id: string;
  name: string;
}

export interface AdoEnvironment {
  hosted: boolean;
  serverVersion: string;
  /** The collection URL Azure DevOps reports for this server. */
  serviceLocation: string;
  /** The collection URL StrideAI uses; differs when people reach the server at another address. */
  collectionUri: string;
  /** Why Azure DevOps could not be reached during start-up, if it could not. */
  problem?: string;
}

let environment: AdoEnvironment = { hosted: true, serverVersion: "", serviceLocation: "", collectionUri: "" };

export function adoEnvironment(): AdoEnvironment {
  return environment;
}

function withSlash(url: string): string {
  return url.replace(/\/?$/, "/");
}

/**
 * The collection URL at the address people actually opened. Azure DevOps Server reports its configured public URL,
 * which can differ (another host name, http instead of https), and requests to it then fail without a visible error.
 */
function browserCollectionUri(serviceLocation: string): string {
  try {
    const service = new URL(serviceLocation);
    const page = new URL(document.referrer || window.location.href);
    if (page.origin === service.origin) return serviceLocation;
    const collection = service.pathname.split("/").filter(Boolean).pop()?.toLowerCase();
    const segments = page.pathname.split("/");
    const index = collection ? segments.findIndex((segment) => decodeURIComponent(segment).toLowerCase() === collection) : -1;
    return index > 0 ? `${page.origin}${segments.slice(0, index + 1).join("/")}/` : `${page.origin}${service.pathname}`;
  } catch {
    return serviceLocation;
  }
}

export async function initializeAdo(): Promise<AdoProject> {
  await SDK.ready();
  markStart("connect");
  const location = await SDK.getService<ILocationService>(CommonServiceIds.LocationService);
  const serviceLocation = await location.getServiceLocation();
  if (!serviceLocation) throw new Error("Azure DevOps did not provide the current collection URL.");
  markStart("address");
  let hosted = /(^|\.)dev\.azure\.com$|\.visualstudio\.com$/i.test(new URL(serviceLocation).hostname);
  let serverVersion = "";
  try {
    const host = SDK.getHost();
    if (typeof host.isHosted === "boolean") hosted = host.isHosted;
    serverVersion = host.serviceVersion || "";
  } catch {
    // Older hosts do not describe themselves; the URL decides.
  }
  environment = { hosted, serverVersion, serviceLocation, collectionUri: serviceLocation };
  if (!hosted) {
    environment = { ...environment, ...(await findReachableCollection(serviceLocation)) };
    markStart("server check");
  }
  const project = await currentProject(environment.collectionUri);
  markStart("project");
  if (!project) {
    throw new Error(
      "StrideAI could not tell which project this page belongs to. Open it from a project's menu or from Project settings, then reload the page.",
    );
  }
  return { id: project.id, name: project.name, collectionUri: environment.collectionUri };
}

/**
 * Start-up for a page in Organization settings, which belongs to no project: the collection's address and whether it is
 * Azure DevOps Services, so requests carry the sign-in only to Azure DevOps hosts.
 */
export async function initializeOrganization(): Promise<{ collectionUri: string; hosted: boolean; name: string }> {
  await SDK.ready();
  const location = await SDK.getService<ILocationService>(CommonServiceIds.LocationService);
  const serviceLocation = await location.getServiceLocation();
  if (!serviceLocation) throw new Error("Azure DevOps did not provide the current collection URL.");
  let hosted = /(^|\.)dev\.azure\.com$|\.visualstudio\.com$/i.test(new URL(serviceLocation).hostname);
  let name = "";
  try {
    const host = SDK.getHost();
    if (typeof host.isHosted === "boolean") hosted = host.isHosted;
    name = host.name || "";
  } catch {
    // Older hosts do not describe themselves; the URL decides.
  }
  environment = { hosted, serverVersion: "", serviceLocation, collectionUri: serviceLocation };
  return { collectionUri: serviceLocation, hosted, name: name || organizationName(serviceLocation) };
}

/** The organization's name from its address: dev.azure.com/{name} or {name}.visualstudio.com. */
export function organizationName(collectionUri: string): string {
  try {
    const url = new URL(collectionUri);
    if (url.hostname === "dev.azure.com") return url.pathname.split("/").filter(Boolean)[0] || "";
    if (url.hostname.endsWith(".visualstudio.com")) return url.hostname.split(".")[0];
    return url.pathname.split("/").filter(Boolean).pop() || url.hostname;
  } catch {
    return "";
  }
}

/**
 * The current project. Azure DevOps Services always sends it with the handshake, but Azure DevOps Server 2022 can leave it out,
 * for example on Project settings pages, so the page data service and then the page address are asked as well.
 */
async function currentProject(collectionUri: string): Promise<{ id: string; name: string } | undefined> {
  try {
    const project = SDK.getWebContext()?.project;
    if (project?.id && project.name) return { id: project.id, name: project.name };
  } catch {
    // Not part of the handshake.
  }
  try {
    const pages = await SDK.getService<IProjectPageService>(CommonServiceIds.ProjectPageService);
    const project = await pages.getProject();
    if (project?.id && project.name) return { id: project.id, name: project.name };
  } catch {
    // The page data service is not available on this page.
  }
  const name = projectNameFromPage(collectionUri);
  if (!name) return undefined;
  try {
    const project = await request<{ id: string; name: string }>(
      `${withSlash(collectionUri)}_apis/projects/${encodeURIComponent(name)}?api-version=7.1`,
    );
    return project?.id ? { id: project.id, name: project.name } : undefined;
  } catch {
    return undefined;
  }
}

/** The project segment of the host page address, such as "Shop" in https://server/tfs/DefaultCollection/Shop/_settings/... */
function projectNameFromPage(collectionUri: string): string | undefined {
  try {
    const collection = new URL(collectionUri).pathname
      .split("/")
      .filter(Boolean)
      .map((part) => decodeURIComponent(part).toLowerCase());
    const segments = new URL(document.referrer || window.location.href).pathname
      .split("/")
      .filter(Boolean)
      .map((part) => decodeURIComponent(part));
    for (let start = 0; start + collection.length < segments.length; start++) {
      if (collection.every((part, offset) => segments[start + offset].toLowerCase() === part)) {
        const candidate = segments[start + collection.length];
        return candidate.startsWith("_") ? undefined : candidate;
      }
    }
  } catch {
    // No usable page address.
  }
  return undefined;
}

/** On Azure DevOps Server, tries the address people opened first, then the server's own URL; also learns the REST API version. */
async function findReachableCollection(serviceLocation: string): Promise<Pick<AdoEnvironment, "collectionUri" | "problem">> {
  const candidates = [...new Set([withSlash(browserCollectionUri(serviceLocation)), withSlash(serviceLocation)])];
  const failures: string[] = [];
  for (const candidate of candidates) {
    try {
      await fetchOk(`${candidate}_apis/projects?$top=1&api-version=7.1`);
      return { collectionUri: candidate, problem: undefined };
    } catch (error) {
      failures.push(errorText(error));
    }
  }
  return { collectionUri: candidates[0], problem: failures.join(" ") };
}

// Azure DevOps Services accepts every version used here; Server 2020 stops at 6.0, 2022 at 7.0, 2022.1 at 7.1.
let apiLevel = Infinity;
const KNOWN_LEVELS = [7.1, 7.0, 6.0, 5.0];

/** The highest REST API version in use, for diagnostics. */
export function apiLevelLabel(): string {
  return apiLevel === Infinity ? "latest" : apiLevel.toFixed(1);
}

export function supportsApiVersion(version: number): boolean {
  return apiLevel >= version;
}

function withApiVersion(url: string, update: (version: number, preview: boolean) => string | undefined): string {
  return url.replace(/([?&]api-version=)(\d+\.\d+)(-preview(?:\.\d+)?)?/, (match, prefix: string, version: string, preview?: string) => {
    const next = update(Number(version), !!preview);
    return next ? `${prefix}${next}` : match;
  });
}

function fitApiVersion(url: string): string {
  return withApiVersion(url, (version, preview) => (version > apiLevel ? `${apiLevel.toFixed(1)}${preview ? "-preview" : ""}` : undefined));
}

/** Adjusts the API version after the server rejected it; returns undefined when a retry would not help. */
function retryVersion(url: string, typeKey: string, message: string): string | undefined {
  const requested = Number(/[?&]api-version=(\d+\.\d+)/.exec(url)?.[1]);
  if (typeKey === "VssVersionOutOfRangeException" || /out of range for this server/i.test(message)) {
    const latest = Number(/latest REST API version[^0-9]*(\d+\.\d+)/i.exec(message)?.[1]);
    const next = latest || KNOWN_LEVELS.find((level) => level < requested);
    if (!next || next >= requested) return undefined;
    apiLevel = Math.min(apiLevel, next);
    return fitApiVersion(url);
  }
  if (typeKey === "VssInvalidPreviewVersionException" || /-preview flag must be supplied/i.test(message)) {
    const updated = withApiVersion(url, (version, preview) => (preview ? undefined : `${version.toFixed(1)}-preview`));
    return updated !== url ? updated : undefined;
  }
  return undefined;
}

export function apiUrl(project: AdoProject, path: string): string {
  return projectApi(project, `wit/${path}`);
}

export function collectionUrl(project: AdoProject): string {
  return project.collectionUri.replace(/\/?$/, "/");
}

export function projectApi(project: AdoProject, path: string): string {
  return `${collectionUrl(project)}${encodeURIComponent(project.id)}/_apis/${path}`;
}

export function workItemUrl(project: AdoProject, id: number): string {
  return `${collectionUrl(project)}${encodeURIComponent(project.name)}/_workitems/edit/${id}`;
}

/**
 * Whether a request to this URL may carry the person's Azure DevOps token: the collection's own origin, or an
 * Azure DevOps Services host over HTTPS. Anything else (a link planted in a work item, a model's answer) never gets it.
 */
export function mayCarryAdoToken(url: string, collectionUris: string[]): boolean {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return false;
  }
  for (const collectionUri of collectionUris) {
    try {
      if (collectionUri && target.origin === new URL(collectionUri).origin) return true;
    } catch {
      // Not a usable address; the next one, or the hosted service names below, decide.
    }
  }
  return (
    target.protocol === "https:" &&
    (target.hostname === "dev.azure.com" || target.hostname.endsWith(".dev.azure.com") || target.hostname.endsWith(".visualstudio.com"))
  );
}

export async function fetchOk(url: string, init?: RequestInit, attempt = 0): Promise<Response> {
  const target = fitApiVersion(url);
  // Every page calls initializeAdo first, which sets the server's address. On Azure DevOps Server the address people
  // opened can differ from the configured one; both are the same server. Before that, only Azure DevOps Services hosts
  // get the token, so nothing that runs early can send it to another address.
  const known = environment.serviceLocation
    ? [environment.collectionUri, environment.serviceLocation, browserCollectionUri(environment.serviceLocation)]
    : [];
  if (!mayCarryAdoToken(target, known)) {
    throw new Error(`Refusing to send your Azure DevOps sign-in to ${new URL(target).host}.`);
  }
  const token = await SDK.getAccessToken();
  let response: Response;
  try {
    response = await fetch(target, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.headers || {}),
      },
    });
  } catch (error) {
    throw new Error(
      `Could not reach Azure DevOps at ${new URL(target).origin} (${errorText(error)}). The server address, a proxy, or a certificate may be blocking the request.`,
      { cause: error },
    );
  }
  if (!response.ok) {
    const body = await response.text();
    let message = body || response.statusText;
    let typeKey = "";
    let customProperties: Record<string, unknown> | undefined;
    try {
      const parsed = JSON.parse(body) as { message?: string; typeKey?: string; customProperties?: Record<string, unknown> };
      message = parsed.message || message;
      typeKey = parsed.typeKey || "";
      customProperties = parsed.customProperties;
    } catch {
      // Keep the raw body.
    }
    const retry = response.status === 400 && attempt < 2 ? retryVersion(target, typeKey, message) : undefined;
    if (retry) return fetchOk(retry, init, attempt + 1);
    // customProperties carries the per-field details of a refused work item save.
    throw Object.assign(new Error(`Azure DevOps request failed (${response.status}): ${message}`), { customProperties });
  }
  return response;
}

export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const text = await (await fetchOk(url, init)).text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function requestText(url: string): Promise<string> {
  return (await fetchOk(url, { headers: { Accept: "text/plain" } })).text();
}

export const JSON_HEADERS = { "Content-Type": "application/json" };

/** Code and wiki search run on a separate host in Azure DevOps Services. */
export function searchServiceUrl(project: AdoProject): string {
  const url = new URL(project.collectionUri);
  if (url.hostname === "dev.azure.com") {
    return `https://almsearch.dev.azure.com/${url.pathname.split("/").filter(Boolean)[0]}/`;
  }
  if (url.hostname.endsWith(".visualstudio.com")) {
    return `https://almsearch.dev.azure.com/${url.hostname.split(".")[0]}/`;
  }
  return collectionUrl(project);
}

export function escapeWiqlString(value: string): string {
  return value.replace(/'/g, "''");
}

/** The HTTP status of a failed Azure DevOps request, read from its error, or undefined for other errors. */
export function failedStatus(error: unknown): number | undefined {
  const match = /request failed \((\d{3})\)/.exec(errorText(error));
  return match ? Number(match[1]) : undefined;
}
