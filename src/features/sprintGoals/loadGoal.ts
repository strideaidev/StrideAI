// Reads what a sprint goal is measured against: the team's sprints, the backlog items planned in one sprint, and the
// linked items as they are now. One WIQL query and batched reads of a handful of fields; the process's levels, types and
// field list come from the shared 12-hour cache.
import {
  AdoProject,
  AdoTeam,
  getBugType,
  getFieldDefinitions,
  getTeamAreas,
  getWorkItemsMany,
  listBacklogLevels,
  listTeamIterations,
  listWorkItemTypes,
  queryIds,
  teamAreaClause,
} from "../../platform/ado";
import { escapeWiqlString } from "../../platform/ado/core";
import { guessCategory, POINT_FIELDS } from "../../lib/rollup";
import { GoalItem, GoalSprint } from "./goals";

/** More backlog items than this in one sprint are left out of the list to link from. */
export const SPRINT_ITEMS_LIMIT = 300;

export async function teamSprints(project: AdoProject, team: AdoTeam): Promise<GoalSprint[]> {
  return (await listTeamIterations(project, team)).map((iteration) => ({
    id: iteration.id,
    name: iteration.name,
    path: iteration.path,
    ...(iteration.attributes?.startDate ? { start: iteration.attributes.startDate } : {}),
    ...(iteration.attributes?.finishDate ? { finish: iteration.attributes.finishDate } : {}),
  }));
}

/** The items with these IDs as they are now; ones that can't be read (deleted, another project) are left out. */
export async function readItems(project: AdoProject, ids: number[]): Promise<GoalItem[]> {
  if (!ids.length) return [];
  const [types, definitions] = await Promise.all([
    listWorkItemTypes(project).catch(() => []),
    getFieldDefinitions(project).catch(() => new Map<string, unknown>()),
  ]);
  const sizeField = POINT_FIELDS.find((field) => definitions.has(field.toLowerCase()));
  const categories = new Map(
    types.map((type) => [type.name.toLowerCase(), new Map((type.states || []).map((state) => [state.name.toLowerCase(), state.category]))]),
  );
  const fields = ["System.Id", "System.Title", "System.WorkItemType", "System.State", ...(sizeField ? [sizeField] : [])];
  return (await getWorkItemsMany(project, ids, fields)).map((item) => {
    const type = String(item.fields["System.WorkItemType"] || "");
    const state = String(item.fields["System.State"] || "");
    const size = sizeField ? Number(item.fields[sizeField]) : NaN;
    return {
      id: item.id,
      title: String(item.fields["System.Title"] || ""),
      type,
      state,
      category: categories.get(type.toLowerCase())?.get(state.toLowerCase()) || guessCategory(state),
      ...(Number.isFinite(size) ? { size } : {}),
    };
  });
}

/**
 * The backlog items (stories and bugs, not their tasks) in the team's areas that are planned in the sprint: what a goal
 * can be linked to and what the AI drafts from.
 */
export async function sprintItems(project: AdoProject, team: AdoTeam, sprint: GoalSprint): Promise<GoalItem[]> {
  const [levels, bugType, areas] = await Promise.all([
    listBacklogLevels(project).catch(() => []),
    getBugType(project).catch(() => undefined),
    getTeamAreas(project, team).catch(() => []),
  ]);
  const types = [
    ...new Set([...levels.filter((level) => level.kind === "requirement").flatMap((level) => level.types), ...(bugType ? [bugType] : [])]),
  ];
  const areaClause = teamAreaClause(areas);
  const wiql = [
    "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
    `AND [System.IterationPath] = '${escapeWiqlString(sprint.path)}'`,
    ...(types.length ? [`AND [System.WorkItemType] IN (${types.map((type) => `'${escapeWiqlString(type)}'`).join(", ")})`] : []),
    ...(areaClause ? [`AND ${areaClause}`] : []),
    "ORDER BY [System.Id]",
  ].join(" ");
  return readItems(project, await queryIds(project, wiql, SPRINT_ITEMS_LIMIT));
}
