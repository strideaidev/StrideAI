// What a design needs to know about the project before the model is asked: which type plays each role, the fields of
// those types, the team (area, bug setting, sprints, velocity, people), values remembered for list fields, recent work
// items to spot duplicates, and what was created from this document before. Everything is read from Azure DevOps.
import {
  AdoProject,
  AdoTeam,
  getBugType,
  getFieldDefinitions,
  getTeamDefaults,
  getWorkItemsMany,
  getWorkItemTypeFields,
  listBacklogLevels,
  listMyTeams,
  listProjectTeams,
  listTeamIterations,
  listWorkItemTypes,
  queryIds,
  TeamDefaults,
  TeamIteration,
} from "../../platform/ado";
import { listNotes } from "../../platform/cache";
import { wiqlList } from "../../assistant/toolkit";
import type { ExistingItem } from "./checks";
import { classifyFields, pointsFieldOf, rememberedValues } from "./fieldPlan";
import { BugsBehavior, roleMap, RoleMap } from "./levels";
import type { FieldSpec, Role } from "./model";
import { averageVelocity, comingSprints, Sprint } from "./sequence";
import { loadSkipped, loadSourceRecord, SourceRecord } from "./draftStore";

export interface DesignContext {
  roles: RoleMap;
  bugs: BugsBehavior;
  team?: AdoTeam;
  areaPath?: string;
  fieldsByType: Record<string, FieldSpec[]>;
  skipped: Record<string, string[]>;
  remembered: Record<string, Map<string, string>>;
  pointsField?: string;
  sprints: Sprint[];
  velocity?: number;
  /** Story points the team gave its recent finished stories. */
  recentPoints: number[];
  existing: ExistingItem[];
  record?: SourceRecord;
  notes: string[];
}

const FIELD_VALUES_TOPIC = "Field values: ";

/** The team to design for: the one named, else the person's first team, else the project's first. */
async function pickTeam(project: AdoProject, wanted?: string): Promise<AdoTeam | undefined> {
  const all = await listProjectTeams(project).catch(() => [] as AdoTeam[]);
  if (wanted) {
    const named = all.find((team) => team.name.toLowerCase() === wanted.toLowerCase() || team.id === wanted);
    if (named) return named;
  }
  const mine = await listMyTeams(project).catch(() => [] as AdoTeam[]);
  return mine[0] || all.find((team) => team.name === `${project.name} Team`) || all[0];
}

export async function loadDesignContext(project: AdoProject, options: { team?: string; documentKey: string }): Promise<DesignContext> {
  const notes: string[] = [];
  const [levels, types, bugType, definitions, team] = await Promise.all([
    listBacklogLevels(project).catch(() => []),
    listWorkItemTypes(project).catch(() => []),
    getBugType(project),
    getFieldDefinitions(project).catch(() => new Map()),
    pickTeam(project, options.team),
  ]);
  const roles = roleMap(
    levels,
    types.map((type) => type.name),
    bugType,
  );
  if (!roles.story) throw new Error("This project's process has no requirement backlog level, so there is nowhere to put stories.");
  if (!roles.feature) notes.push("noFeatureLevel");
  const defaults: TeamDefaults = team ? await getTeamDefaults(project, team).catch(() => ({})) : {};
  const used = [...new Set(Object.values(roles).filter((type): type is string => !!type))];
  const fieldsByType: Record<string, FieldSpec[]> = {};
  await Promise.all(
    used.map(async (type) => {
      fieldsByType[type] = classifyFields(await getWorkItemTypeFields(project, type).catch(() => []), definitions);
    }),
  );
  const saved = listNotes(project.id);
  const remembered: Record<string, Map<string, string>> = {};
  for (const type of used)
    remembered[type] = rememberedValues(saved.find((note) => note.topic === `${FIELD_VALUES_TOPIC}${type}`.slice(0, 40))?.text);
  const pointsField = pointsFieldOf(fieldsByType[roles.story] || []);
  const [skipped, record, iterations] = await Promise.all([
    loadSkipped(project.id),
    loadSourceRecord(project.id, options.documentKey).catch(() => undefined),
    team ? listTeamIterations(project, team).catch(() => [] as TeamIteration[]) : Promise.resolve([] as TeamIteration[]),
  ]);
  const completed = new Set(
    types
      .filter((type) => [roles.story, roles.bug].includes(type.name))
      .flatMap((type) => (type.states || []).filter((state) => state.category === "Completed").map((state) => state.name)),
  );
  const history = await teamHistory(project, roles, iterations, [...completed], pointsField, defaults.defaultArea).catch(() => ({
    velocity: undefined,
    recentPoints: [] as number[],
    existing: [] as ExistingItem[],
  }));
  return {
    roles,
    bugs: defaults.bugsBehavior,
    ...(team ? { team } : {}),
    ...(defaults.defaultArea ? { areaPath: defaults.defaultArea } : {}),
    fieldsByType,
    skipped,
    remembered,
    ...(pointsField ? { pointsField } : {}),
    sprints: comingSprints(iterations),
    ...history,
    ...(record ? { record } : {}),
    notes,
  };
}

/** Velocity of the last three sprints, the points of recent finished stories, and recent items for the duplicate check. */
async function teamHistory(
  project: AdoProject,
  roles: RoleMap,
  iterations: TeamIteration[],
  completedStates: string[],
  pointsField: string | undefined,
  area: string | undefined,
): Promise<{ velocity?: number; recentPoints: number[]; existing: ExistingItem[] }> {
  const requirementTypes = [roles.story, roles.bug].filter((type): type is string => !!type);
  const areaClause = area ? `AND [System.AreaPath] UNDER '${area.replace(/'/g, "''")}'` : "";
  const past = iterations
    .filter((iteration) => String(iteration.attributes?.timeFrame ?? "").toLowerCase() === "past" || iteration.attributes?.timeFrame === 0)
    .slice(-3);
  const fields = ["System.Id", "System.Title", "System.WorkItemType", "System.IterationPath", ...(pointsField ? [pointsField] : [])];
  let velocity: number | undefined;
  let recentPoints: number[] = [];
  if (past.length && completedStates.length && requirementTypes.length) {
    const ids = await queryIds(
      project,
      `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] IN ${wiqlList(requirementTypes)} AND [System.State] IN ${wiqlList(completedStates)} AND [System.IterationPath] IN ${wiqlList(past.map((iteration) => iteration.path))}`,
      600,
    );
    const done = ids.length ? await getWorkItemsMany(project, ids, fields) : [];
    if (pointsField) {
      velocity = averageVelocity(
        past.map((iteration) =>
          done
            .filter((item) => item.fields["System.IterationPath"] === iteration.path)
            .reduce((sum, item) => sum + (Number(item.fields[pointsField]) || 0), 0),
        ),
      );
      recentPoints = done.map((item) => Number(item.fields[pointsField])).filter((points) => Number.isFinite(points) && points > 0);
    }
  }
  const designTypes = (["epic", "feature", "story", "bug"] as Role[]).map((role) => roles[role]).filter((type): type is string => !!type);
  const recentIds = await queryIds(
    project,
    `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.WorkItemType] IN ${wiqlList(designTypes)} AND [System.State] <> 'Removed' AND [System.ChangedDate] >= @today - 365 ${areaClause} ORDER BY [System.ChangedDate] DESC`,
    1500,
  ).catch(() => [] as number[]);
  const recent = recentIds.length ? await getWorkItemsMany(project, recentIds, ["System.Id", "System.Title", "System.WorkItemType"]) : [];
  return {
    ...(velocity ? { velocity } : {}),
    recentPoints,
    existing: recent.map((item) => ({
      id: item.id,
      title: String(item.fields["System.Title"] || ""),
      type: String(item.fields["System.WorkItemType"] || ""),
    })),
  };
}

/** One sentence on how the team sizes stories, for the detail prompt. */
export function sizingHint(points: number[]): string | undefined {
  if (points.length < 5) return undefined;
  const sorted = [...points].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  return `The team's recent finished stories have a median of ${median} points (from ${sorted[0]} to ${sorted[sorted.length - 1]}); size like them.`;
}
