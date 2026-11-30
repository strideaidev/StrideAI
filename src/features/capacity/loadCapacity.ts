// Reads what the capacity overview needs from Azure DevOps with the signed-in person's own permissions: each team's
// sprint, capacity, days off, working days, area paths and the task-level work in the sprint. No model is involved.
import {
  AdoProject,
  AdoTeam,
  failedStatus,
  getTeamAreas,
  getTeamCapacity,
  getWorkItemsMany,
  listTeamIterations,
  listWorkItemTypes,
  queryIds,
  teamAreaClause,
  TeamIteration,
} from "../../platform/ado";
import { escapeWiqlString } from "../../platform/ado/core";
import { teamSetup } from "./teamSetup";
import { mapLimit } from "../../lib/async";
import { localToday } from "../../lib/dates";
import { errorText } from "../../lib/errors";
import { combine, Overview, sprintOnDate, teamCapacity, TeamCapacityResult } from "./capacity";

/** At most this many teams in one overview, so a page or widget stays quick. */
export const MAX_TEAMS = 30;
const MAX_ITEMS = 2000;

/** Which sprint each team shows: its current one, the one it has on a date, or one by path or name (one team only). */
export type SprintChoice = { kind: "current" } | { kind: "date"; date: string } | { kind: "path"; path: string };

export function parseSprintChoice(value: unknown): SprintChoice {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || /^current$/i.test(text)) return { kind: "current" };
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return { kind: "date", date: text };
  return { kind: "path", path: text.slice(0, 400) };
}

export interface TeamProblem {
  team: string;
  /** noSprint: no sprint matches; denied: no permission to read capacity; failed: anything else. */
  reason: "noSprint" | "denied" | "failed";
  message?: string;
}

export interface CapacityOverview extends Overview {
  sprintChoice: SprintChoice;
  problems: TeamProblem[];
  /** True when a team had more task-level items than were read. */
  capped?: boolean;
}

const frame = (value: string | number | undefined) => (typeof value === "number" ? ["past", "current", "future"][value] : value);

export function pickSprint(sprints: TeamIteration[], choice: SprintChoice, today = localToday()): TeamIteration | undefined {
  if (choice.kind === "current")
    return sprints.find((sprint) => frame(sprint.attributes?.timeFrame) === "current") || sprintOnDate(sprints, today);
  if (choice.kind === "date") return sprintOnDate(sprints, choice.date);
  const wanted = choice.path.toLowerCase();
  return (
    sprints.find((sprint) => sprint.path.toLowerCase() === wanted || sprint.name.toLowerCase() === wanted) ||
    sprints.find((sprint) => sprint.path.toLowerCase().endsWith(`\\${wanted}`))
  );
}

/** Removed states of each type, from the process; a state literally named Removed when the process can't be read. */
async function removedStates(project: AdoProject): Promise<(type: string, state: string) => boolean> {
  const types = await listWorkItemTypes(project).catch(() => []);
  const removed = new Set(
    types.flatMap((type) =>
      (type.states || []).filter((state) => state.category === "Removed").map((state) => `${type.name}|${state.name}`.toLowerCase()),
    ),
  );
  return (type, state) => removed.has(`${type}|${state}`.toLowerCase()) || (!types.length && state.toLowerCase() === "removed");
}

interface Identity {
  id?: string;
  uniqueName?: string;
  displayName?: string;
}

const identityOf = (value: unknown): Identity | undefined =>
  value && typeof value === "object" ? (value as Identity) : typeof value === "string" && value ? { displayName: value } : undefined;

async function loadTeam(
  project: AdoProject,
  team: AdoTeam,
  choice: SprintChoice,
  isRemoved: (type: string, state: string) => boolean,
  today: string,
): Promise<{ result?: TeamCapacityResult; problem?: TeamProblem; capped?: boolean }> {
  try {
    const sprint = pickSprint(await listTeamIterations(project, team), choice, today);
    if (!sprint) return { problem: { team: team.name, reason: "noSprint" } };
    const [setup, areas, capacity] = await Promise.all([
      teamSetup(project, team),
      getTeamAreas(project, team).catch(() => []),
      getTeamCapacity(project, team, sprint.id),
    ]);
    const conditions = [
      "[System.TeamProject] = @project",
      `[System.IterationPath] = '${escapeWiqlString(sprint.path)}'`,
      `[System.WorkItemType] IN (${setup.taskTypes.map((type) => `'${escapeWiqlString(type)}'`).join(", ")})`,
      teamAreaClause(areas),
    ].filter(Boolean);
    const ids = await queryIds(project, `SELECT [System.Id] FROM WorkItems WHERE ${conditions.join(" AND ")}`, MAX_ITEMS + 1);
    const fields = ["System.WorkItemType", "System.State", "System.AssignedTo", setup.activityField, setup.remainingField];
    const items = ids.length ? await getWorkItemsMany(project, ids.slice(0, MAX_ITEMS), fields) : [];
    const result = teamCapacity({
      team: { id: team.id, name: team.name },
      sprint: {
        id: sprint.id,
        name: sprint.name,
        path: sprint.path,
        start: sprint.attributes?.startDate,
        finish: sprint.attributes?.finishDate,
      },
      workingDays: setup.workingDays,
      teamDaysOff: capacity.teamDaysOff,
      people: (capacity.capacity.teamMembers || []).map((member) => {
        const identity = member.teamMember;
        return {
          id: identity?.id,
          uniqueName: identity?.uniqueName,
          name: identity?.displayName || identity?.uniqueName || "",
          activities: (member.activities || []).map((entry) => ({ name: entry.name || "", perDay: Number(entry.capacityPerDay) || 0 })),
          daysOff: member.daysOff || [],
        };
      }),
      items: items
        .filter((item) => !isRemoved(String(item.fields["System.WorkItemType"] || ""), String(item.fields["System.State"] || "")))
        .map((item) => {
          const assignee = identityOf(item.fields["System.AssignedTo"]);
          return {
            id: item.id,
            assignedTo: assignee
              ? { id: assignee.id, uniqueName: assignee.uniqueName, name: assignee.displayName || assignee.uniqueName || "" }
              : undefined,
            activity: typeof item.fields[setup.activityField] === "string" ? String(item.fields[setup.activityField]) : undefined,
            remaining: Number(item.fields[setup.remainingField]) || 0,
          };
        }),
      today,
    });
    return { result, capped: ids.length > MAX_ITEMS };
  } catch (error) {
    const status = failedStatus(error);
    return {
      problem: { team: team.name, reason: status === 401 || status === 403 ? "denied" : "failed", message: errorText(error).slice(0, 300) },
    };
  }
}

/** The capacity overview of up to MAX_TEAMS teams, read four teams at a time. */
export async function loadCapacityOverview(project: AdoProject, teams: AdoTeam[], choice: SprintChoice): Promise<CapacityOverview> {
  const today = localToday();
  const isRemoved = await removedStates(project);
  const unique = teams.filter((team, index) => teams.findIndex((other) => other.id === team.id) === index).slice(0, MAX_TEAMS);
  const loaded = await mapLimit(unique, 4, (team) => loadTeam(project, team, choice, isRemoved, today));
  const results = loaded.flatMap((entry) => (entry.result ? [entry.result] : []));
  return {
    ...combine(results),
    sprintChoice: choice,
    problems: loaded.flatMap((entry) => (entry.problem ? [entry.problem] : [])),
    ...(loaded.some((entry) => entry.capped) ? { capped: true } : {}),
  };
}
