import { errorText } from "../../lib/errors";
import { AdoProject, AdoTeam, apiUrl, collectionUrl, request, WorkItem } from "./core";
import { getTeamAreas, teamApi, teamAreaClause } from "./teams";

export interface WiqlResult {
  queryType?: string;
  columns?: { referenceName: string; name: string }[];
  workItems?: { id: number }[];
  workItemRelations?: { rel?: string | null; source?: { id: number } | null; target?: { id: number } | null }[];
}

/** Runs WIQL; a team is needed for team macros such as @CurrentIteration and @TeamAreas. */
export async function queryByWiql(project: AdoProject, query: string, team: AdoTeam | undefined, top: number): Promise<WiqlResult> {
  const base = team ? teamApi(project, team, "wit/wiql") : apiUrl(project, "wiql");
  return request<WiqlResult>(`${base}?$top=${Math.max(1, Math.floor(top))}&api-version=7.0`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
}

export interface SavedQuery {
  id: string;
  name: string;
  path: string;
  wiql?: string;
  isFolder?: boolean;
}

function queryPath(value: string): string {
  return value
    .split("/")
    .map((segment) => encodeURIComponent(segment.trim()))
    .join("/");
}

export async function findSavedQuery(project: AdoProject, nameOrPath: string): Promise<SavedQuery | undefined> {
  const value = nameOrPath.trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) || value.includes("/")) {
    return request<SavedQuery>(`${apiUrl(project, `queries/${queryPath(value)}`)}?$expand=wiql&api-version=7.0`);
  }
  const result = await request<{ value?: SavedQuery[] }>(
    `${apiUrl(project, "queries")}?$filter=${encodeURIComponent(value)}&$expand=wiql&$top=25&api-version=7.0`,
  );
  const queries = (result.value || []).filter((query) => !query.isFolder);
  return queries.find((query) => query.name.toLowerCase() === value.toLowerCase()) || queries[0];
}

/** One saved query by ID, with its WIQL. */
export async function getSavedQuery(project: AdoProject, id: string): Promise<SavedQuery> {
  return request<SavedQuery>(`${apiUrl(project, `queries/${encodeURIComponent(id)}`)}?$expand=wiql&api-version=7.0`);
}

type QueryNode = SavedQuery & { children?: QueryNode[] };

/** Every saved query (folders excluded) under My Queries and Shared Queries, two levels deep, sorted by path. */
export async function listSavedQueries(project: AdoProject): Promise<SavedQuery[]> {
  const result = await request<{ value?: QueryNode[] }>(`${apiUrl(project, "queries")}?$depth=2&api-version=7.0`);
  const queries: SavedQuery[] = [];
  const walk = (nodes: QueryNode[]) => {
    for (const node of nodes) {
      if (node.isFolder) walk(node.children || []);
      else if (node.id && node.name) queries.push({ id: node.id, name: node.name, path: node.path || node.name });
    }
  };
  walk(result.value || []);
  return queries.sort((a, b) => a.path.localeCompare(b.path));
}

async function getQueryItem(project: AdoProject, path: string): Promise<SavedQuery | undefined> {
  try {
    return await request<SavedQuery>(`${apiUrl(project, `queries/${queryPath(path)}`)}?api-version=7.0`);
  } catch (error) {
    if (/\(404\)|TF401243/.test(errorText(error))) return undefined;
    throw error;
  }
}

/** Saves a query under My Queries or Shared Queries, creating missing subfolders; a query with the same name there gets the new WIQL. */
export async function saveQuery(
  project: AdoProject,
  folder: string,
  name: string,
  wiql: string,
): Promise<SavedQuery & { replaced: boolean }> {
  const segments = folder
    .split("/")
    .map((segment) => segment.trim())
    .filter(Boolean);
  const root = /^my queries$/i.test(segments[0] || "") ? "My Queries" : /^shared queries$/i.test(segments[0] || "") ? "Shared Queries" : "";
  if (!root) throw new Error("The folder must be My Queries, Shared Queries, or a folder under them, such as Shared Queries/Dashboards.");
  let path = root;
  for (const segment of segments.slice(1)) {
    const next = `${path}/${segment}`;
    const existing = await getQueryItem(project, next);
    if (existing && !existing.isFolder) throw new Error(`${next} is a query, not a folder.`);
    if (!existing) {
      await request(`${apiUrl(project, `queries/${queryPath(path)}`)}?api-version=7.0`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: segment, isFolder: true }),
      }).catch(async (error: unknown) => {
        // Another save created it concurrently.
        if (!(await getQueryItem(project, next))?.isFolder) throw error;
      });
    }
    path = next;
  }
  const target = `${path}/${name.trim()}`;
  const replace = async (existing: SavedQuery) => {
    if (existing.isFolder) throw new Error(`${target} is a folder, not a query.`);
    const updated = await request<SavedQuery>(`${apiUrl(project, `queries/${encodeURIComponent(existing.id)}`)}?api-version=7.0`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wiql }),
    });
    return { ...updated, replaced: true };
  };
  const existing = await getQueryItem(project, target);
  if (existing) return replace(existing);
  try {
    const created = await request<SavedQuery>(`${apiUrl(project, `queries/${queryPath(path)}`)}?api-version=7.0`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), wiql }),
    });
    return { ...created, replaced: false };
  } catch (error) {
    // Another click saved it concurrently: update that one instead.
    const raced = await getQueryItem(project, target);
    if (!raced) throw error;
    return replace(raced);
  }
}

export function savedQueryUrl(project: AdoProject, id: string): string {
  return `${collectionUrl(project)}${encodeURIComponent(project.name)}/_queries/query/${encodeURIComponent(id)}/`;
}

export async function listTeamTriageItems(project: AdoProject, team: AdoTeam, limit = 60): Promise<WorkItem[]> {
  const areas = await getTeamAreas(project, team);
  if (!areas.length) throw new Error(`Team '${team.name}' has no area paths configured.`);

  const query = [
    "SELECT [System.Id] FROM WorkItems",
    `WHERE [System.TeamProject] = @project AND ${teamAreaClause(areas)}`,
    "AND [System.State] NOT IN ('Closed', 'Done', 'Removed', 'Completed')",
    "AND [System.ChangedDate] >= @Today - 30",
    "ORDER BY [System.ChangedDate] DESC",
  ].join(" ");
  const result = await request<{ workItems?: { id: number }[] }>(
    `${apiUrl(project, "wiql")}?$top=${Math.max(1, Math.min(200, Math.floor(limit)))}&api-version=7.0`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    },
  );
  const ids = (result.workItems || []).map((item) => item.id);
  if (!ids.length) return [];

  const url = new URL(apiUrl(project, "workitems"));
  url.searchParams.set("ids", ids.join(","));
  url.searchParams.set(
    "fields",
    [
      "System.Id",
      "System.Title",
      "System.WorkItemType",
      "System.State",
      "System.AssignedTo",
      "System.AreaPath",
      "System.IterationPath",
      "System.ChangedDate",
      "System.CreatedDate",
      "System.Description",
    ].join(","),
  );
  url.searchParams.set("api-version", "7.0");
  const items = await request<{ value?: WorkItem[] }>(url.toString());
  return items.value || [];
}

/**
 * Why a WIQL text can't run, or undefined when its shape is fine. Catches the mistakes code can make when it builds
 * WIQL: SQL's SELECT TOP (WIQL has no TOP; the limit goes in $top), an empty IN () list, a missing FROM, or unbalanced
 * brackets and quotes. It does not parse field names or macros; Azure DevOps still checks those.
 */
export function wiqlProblem(query: string): string | undefined {
  const text = query.trim();
  if (!/^select\s/i.test(text)) return "A query must start with SELECT.";
  if (/^select\s+top\b/i.test(text)) return "WIQL has no SELECT TOP; pass the limit as $top instead.";
  if (!/\sfrom\s+(workitems|workitemlinks)\b/i.test(text)) return "A query needs FROM WorkItems or FROM WorkItemLinks.";
  const outside = text.replace(/'(?:[^']|'')*'/g, "''");
  if ((text.match(/'/g) || []).length % 2) return "A quoted value is not closed.";
  if (/\bin\s*\(\s*\)/i.test(outside)) return "An IN list is empty.";
  const count = (pattern: RegExp) => (outside.match(pattern) || []).length;
  if (count(/\(/g) !== count(/\)/g)) return "The parentheses are not balanced.";
  if (count(/\[/g) !== count(/\]/g)) return "The square brackets are not balanced.";
  return undefined;
}
