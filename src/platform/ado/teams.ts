import { cached, HOUR, invalidate } from "../cache";
import { errorText } from "../../lib/errors";
import { AdoProject, AdoTeam, apiUrl, collectionUrl, escapeWiqlString, failedStatus, JSON_HEADERS, request } from "./core";

export async function listProjectTeams(project: AdoProject): Promise<AdoTeam[]> {
  return cached(`${project.id}|teams`, { ttl: 6 * HOUR }, async () => {
    const result = await request<{ value?: AdoTeam[] }>(
      `${collectionUrl(project)}_apis/projects/${encodeURIComponent(project.id)}/teams?$top=500&api-version=7.0`,
    );
    return (result.value || []).map((team) => ({ id: team.id, name: team.name }));
  });
}

/** The teams the signed-in person belongs to; not cached, so team limits follow membership changes right away. */
export async function listMyTeams(project: AdoProject): Promise<AdoTeam[]> {
  const result = await request<{ value?: AdoTeam[] }>(
    `${collectionUrl(project)}_apis/projects/${encodeURIComponent(project.id)}/teams?$mine=true&$top=500&api-version=7.0`,
  );
  return (result.value || []).map((team) => ({ id: team.id, name: team.name }));
}

export function teamApi(project: AdoProject, team: AdoTeam, path: string): string {
  return `${collectionUrl(project)}${encodeURIComponent(project.id)}/${encodeURIComponent(team.id)}/_apis/${path}`;
}

export interface TeamIteration {
  id: string;
  name: string;
  path: string;
  attributes?: { startDate?: string; finishDate?: string; timeFrame?: string | number };
}

/** Team sprints; cached per day because the current sprint is relative to today. */
export async function listTeamIterations(project: AdoProject, team: AdoTeam): Promise<TeamIteration[]> {
  return cached(`${project.id}|team|${team.id}|iterations`, { ttl: 6 * HOUR, stamp: new Date().toDateString() }, async () => {
    const result = await request<{ value?: TeamIteration[] }>(teamApi(project, team, "work/teamsettings/iterations?api-version=7.0"));
    return (result.value || []).map((iteration) => ({
      id: iteration.id,
      name: iteration.name,
      path: iteration.path,
      attributes: iteration.attributes,
    }));
  });
}

export function invalidateTeamIterations(project: AdoProject, team: AdoTeam): Promise<void> {
  return invalidate(`${project.id}|team|${team.id}|iterations`);
}

export interface TeamArea {
  value: string;
  includeChildren: boolean;
}

/** Area paths owned by the team (its team field values). */
export async function getTeamAreas(project: AdoProject, team: AdoTeam): Promise<TeamArea[]> {
  return cached(`${project.id}|team|${team.id}|areas`, { ttl: 6 * HOUR }, async () => {
    const result = await request<{ defaultValue?: string; values?: { value: string; includeChildren?: boolean }[] }>(
      teamApi(project, team, "work/teamsettings/teamfieldvalues?api-version=7.0"),
    );
    const areas = (result.values || []).map((area) => ({ value: area.value, includeChildren: !!area.includeChildren }));
    if (!areas.length && result.defaultValue) areas.push({ value: result.defaultValue, includeChildren: true });
    return areas;
  });
}

/** WIQL condition limiting results to the team's area paths, or an empty string when the team has none. */
export function teamAreaClause(areas: TeamArea[]): string {
  if (!areas.length) return "";
  return `(${areas.map((area) => `[System.AreaPath] ${area.includeChildren ? "UNDER" : "="} '${escapeWiqlString(area.value)}'`).join(" OR ")})`;
}

export interface TeamMember {
  identity?: { displayName?: string; uniqueName?: string; id?: string };
  isTeamAdmin?: boolean;
}

export async function listTeamMembers(project: AdoProject, team: AdoTeam): Promise<TeamMember[]> {
  return cached(`${project.id}|team|${team.id}|members`, { ttl: 6 * HOUR }, async () => {
    const result = await request<{ value?: TeamMember[] }>(
      `${collectionUrl(project)}_apis/projects/${encodeURIComponent(project.id)}/teams/${encodeURIComponent(team.id)}/members?$top=200&api-version=7.1`,
    );
    return (result.value || []).map((member) => ({
      identity: { displayName: member.identity?.displayName, uniqueName: member.identity?.uniqueName, id: member.identity?.id },
      isTeamAdmin: member.isTeamAdmin,
    }));
  });
}

export interface DateRange {
  start?: string;
  end?: string;
}

export interface TeamCapacity {
  teamMembers?: {
    teamMember?: { displayName?: string; uniqueName?: string; id?: string };
    activities?: { name?: string; capacityPerDay?: number }[];
    daysOff?: DateRange[];
  }[];
  totalCapacityPerDay?: number;
  totalDaysOff?: number;
}

export async function getTeamCapacity(
  project: AdoProject,
  team: AdoTeam,
  iterationId: string,
): Promise<{ capacity: TeamCapacity; teamDaysOff: DateRange[] }> {
  const base = `work/teamsettings/iterations/${encodeURIComponent(iterationId)}`;
  const [capacity, teamDaysOff] = await Promise.all([
    request<TeamCapacity & { value?: TeamCapacity["teamMembers"] }>(teamApi(project, team, `${base}/capacities?api-version=7.1`)),
    request<{ daysOff?: DateRange[] }>(teamApi(project, team, `${base}/teamdaysoff?api-version=7.1`)).catch(() => ({ daysOff: [] })),
  ]);
  // Before REST 7.1 the capacities API returns a plain list of members.
  return { capacity: capacity.teamMembers ? capacity : { teamMembers: capacity.value || [] }, teamDaysOff: teamDaysOff.daysOff || [] };
}

/** The team's days off in one sprint; none when they can't be read. */
export async function getTeamDaysOff(project: AdoProject, team: AdoTeam, iterationId: string): Promise<DateRange[]> {
  const path = `work/teamsettings/iterations/${encodeURIComponent(iterationId)}/teamdaysoff?api-version=7.1`;
  return (await request<{ daysOff?: DateRange[] }>(teamApi(project, team, path)).catch(() => ({ daysOff: [] }))).daysOff || [];
}

/** Creates an iteration under the project root (or parentPath) and adds it to the team's sprints. */
export async function createTeamSprint(
  project: AdoProject,
  team: AdoTeam,
  name: string,
  startDate: string,
  finishDate: string,
  parentPath?: string,
): Promise<{ name: string; path: string; existed: boolean }> {
  const node = await createIterationNode(project, name, startDate, finishDate, parentPath);
  await addTeamIteration(project, team, node.id);
  return { name: node.name, path: node.path, existed: node.existed };
}

/** Whether Azure DevOps accepts this as an iteration or area name. */
export function validIterationName(name: string): boolean {
  return /^[^\\/$?*:"&>|#%<+]{1,128}$/.test(name) && !/^\.|\.$/.test(name) && name.trim() === name;
}

/** Path segments under the Iterations root, from a path such as "Project\\Iteration\\PI 1", "PI 1", or "Release 1/PI 1". */
function iterationSegments(project: AdoProject, path?: string): string[] {
  const parts = (path || "").split(/[\\/]/).filter(Boolean);
  if (parts[0]?.toLowerCase() === project.name.toLowerCase()) parts.shift();
  if (parts[0]?.toLowerCase() === "iteration") parts.shift();
  return parts;
}

interface IterationNodeData {
  identifier: string;
  name: string;
  attributes?: { startDate?: string; finishDate?: string };
}

const iterationNodeUrl = (project: AdoProject, segments: string[]) =>
  `${apiUrl(project, `classificationnodes/Iterations${segments.length ? `/${segments.map(encodeURIComponent).join("/")}` : ""}`)}?api-version=7.0`;

async function findIterationNode(project: AdoProject, segments: string[]): Promise<IterationNodeData | undefined> {
  try {
    return await request<IterationNodeData>(iterationNodeUrl(project, segments));
  } catch (error) {
    if (failedStatus(error) === 404) return undefined;
    throw error;
  }
}

/**
 * Creates an iteration, or reuses the one with that name under the same parent, so running it again is safe.
 * Missing parent iterations are created first without dates, because Azure DevOps refuses a child of a node that
 * doesn't exist. An existing iteration without dates gets these dates; one with dates keeps them.
 */
export async function createIterationNode(
  project: AdoProject,
  name: string,
  startDate: string,
  finishDate: string,
  parentPath?: string,
): Promise<{ id: string; name: string; path: string; existed: boolean }> {
  const clean = name.trim();
  if (!validIterationName(clean))
    throw new Error(`'${name}' can't be used as an iteration name: use up to 128 characters without \\ / $ ? * : " & > | # % < +.`);
  if (finishDate.slice(0, 10) < startDate.slice(0, 10)) throw new Error("The finish date must be on or after the start date.");
  const parent = iterationSegments(project, parentPath);
  for (let depth = 1; depth <= parent.length; depth++) {
    const segments = parent.slice(0, depth);
    if (await findIterationNode(project, segments)) continue;
    if (!validIterationName(segments[depth - 1])) throw new Error(`'${segments[depth - 1]}' can't be used as an iteration name.`);
    await request<IterationNodeData>(iterationNodeUrl(project, segments.slice(0, -1)), {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ name: segments[depth - 1] }),
    }).catch(async (error: unknown) => {
      // Someone else created it concurrently.
      if (!(await findIterationNode(project, segments))) throw error;
    });
  }
  const path = [project.name, ...parent, clean].join("\\");
  const attributes = { startDate, finishDate };
  const reuse = async (node: IterationNodeData) => {
    if (!node.attributes?.startDate || !node.attributes?.finishDate) {
      await request<unknown>(iterationNodeUrl(project, [...parent, clean]), {
        method: "PATCH",
        headers: JSON_HEADERS,
        body: JSON.stringify({ attributes }),
      });
    }
    return { id: node.identifier, name: node.name, path, existed: true };
  };
  const existing = await findIterationNode(project, [...parent, clean]);
  let result: { id: string; name: string; path: string; existed: boolean };
  if (existing) result = await reuse(existing);
  else {
    try {
      const node = await request<IterationNodeData>(iterationNodeUrl(project, parent), {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({ name: clean, attributes }),
      });
      result = { id: node.identifier, name: node.name, path, existed: false };
    } catch (error) {
      const raced = await findIterationNode(project, [...parent, clean]);
      if (!raced) throw error;
      result = await reuse(raced);
    }
  }
  await invalidate(`${project.id}|iteration`);
  return result;
}

/** Adds an iteration to the team's sprints; one the team already has is left as it is. */
export async function addTeamIteration(project: AdoProject, team: AdoTeam, iterationId: string): Promise<void> {
  const url = teamApi(project, team, "work/teamsettings/iterations?api-version=7.0");
  try {
    await request<unknown>(url, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ id: iterationId }) });
  } catch (error) {
    const current = await request<{ value?: { id: string }[] }>(url).catch(() => undefined);
    if (current?.value?.some((iteration) => iteration.id.toLowerCase() === iterationId.toLowerCase())) return;
    if (failedStatus(error) === 400 || failedStatus(error) === 409)
      throw new Error(
        `${errorText(error)} The iteration must be under the team ${team.name}'s backlog iteration; check it in Project settings > Team configuration > Iterations.`,
        { cause: error },
      );
    throw error;
  }
}

export interface IterationDates {
  start?: string;
  finish?: string;
}

export interface IterationNode {
  /** The path as WIQL uses it, for example "Shop\\PI 26.4\\Sprint 1". */
  path: string;
  name: string;
  start?: string;
  finish?: string;
  /** 0 for the project's root iteration. */
  depth: number;
  childCount: number;
}

/** Every iteration in the project with its original name and dates. */
export async function listIterationNodes(project: AdoProject): Promise<IterationNode[]> {
  return cached(`${project.id}|iterationnodes`, { ttl: 6 * HOUR, stamp: new Date().toDateString() }, async () => {
    interface Node {
      name?: string;
      path?: string;
      attributes?: { startDate?: string; finishDate?: string };
      children?: Node[];
    }
    const root = await request<Node>(`${apiUrl(project, "classificationnodes/Iterations")}?$depth=10&api-version=7.0`);
    const list: IterationNode[] = [];
    const visit = (node: Node, depth: number) => {
      const path = (node.path || "")
        .replace(/^\\/, "")
        .replace(/\\Iteration(\\|$)/i, "$1")
        .replace(/\\$/, "");
      list.push({
        path,
        name: node.name || path.split("\\").pop() || "",
        depth,
        childCount: (node.children || []).length,
        start: node.attributes?.startDate?.slice(0, 10),
        finish: node.attributes?.finishDate?.slice(0, 10),
      });
      (node.children || []).forEach((child) => visit(child, depth + 1));
    };
    visit(root, 0);
    return list;
  });
}

/** Start and finish dates of every iteration, keyed by iteration path in lower case (for example "project\\sprint 1"). */
export async function getIterationDates(project: AdoProject): Promise<Map<string, IterationDates>> {
  const entries = await cached(`${project.id}|iterationdates`, { ttl: 6 * HOUR, stamp: new Date().toDateString() }, async () => {
    interface Node {
      path?: string;
      attributes?: { startDate?: string; finishDate?: string };
      children?: Node[];
    }
    const root = await request<Node>(`${apiUrl(project, "classificationnodes/Iterations")}?$depth=10&api-version=7.0`);
    const list: [string, IterationDates][] = [];
    const visit = (node: Node) => {
      const path = (node.path || "")
        .replace(/^\\/, "")
        .replace(/\\Iteration(\\|$)/i, "$1")
        .replace(/\\$/, "");
      list.push([
        path.toLowerCase(),
        { start: node.attributes?.startDate?.slice(0, 10), finish: node.attributes?.finishDate?.slice(0, 10) },
      ]);
      (node.children || []).forEach(visit);
    };
    visit(root);
    return list;
  });
  return new Map(entries);
}

export interface TeamDefaults {
  /** The area path new work items get on this team's backlog. */
  defaultArea?: string;
  /** Where the team shows bugs: with requirements, with tasks, or not on the backlogs. */
  bugsBehavior?: "asRequirements" | "asTasks" | "off";
}

/** The team's default area and bug setting, for placing new items where the team will see them. */
export async function getTeamDefaults(project: AdoProject, team: AdoTeam): Promise<TeamDefaults> {
  return cached(`${project.id}|team|${team.id}|defaults`, { ttl: 6 * HOUR }, async () => {
    const [fields, settings] = await Promise.all([
      request<{ defaultValue?: string }>(teamApi(project, team, "work/teamsettings/teamfieldvalues?api-version=7.0")).catch(
        () => undefined,
      ),
      request<{ bugsBehavior?: string }>(teamApi(project, team, "work/teamsettings?api-version=7.0")).catch(() => undefined),
    ]);
    const behavior = settings?.bugsBehavior;
    return {
      ...(fields?.defaultValue ? { defaultArea: fields.defaultValue } : {}),
      ...(behavior === "asRequirements" || behavior === "asTasks" || behavior === "off" ? { bugsBehavior: behavior } : {}),
    };
  });
}
