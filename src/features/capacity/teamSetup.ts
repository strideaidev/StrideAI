// A team's working days and, from its process, which work item types are task-level and which fields hold Activity and
// Remaining Work. Small on purpose: the chat's capacity card reads the working days without loading the overview.
import { AdoProject, AdoTeam } from "../../platform/ado";
import { request } from "../../platform/ado/core";
import { teamApi } from "../../platform/ado/teams";
import { cached, HOUR } from "../../platform/cache";
import { weekdayNumbers } from "./capacity";

const ACTIVITY = "Microsoft.VSTS.Common.Activity";
const REMAINING_WORK = "Microsoft.VSTS.Scheduling.RemainingWork";

export interface TeamSetup {
  workingDays: number[];
  taskTypes: string[];
  activityField: string;
  remainingField: string;
}

interface RawBacklogs {
  taskBacklog?: { workItemTypes?: { name?: string }[] };
  bugWorkItems?: { workItemTypes?: { name?: string }[] };
  backlogFields?: { typeFields?: Record<string, string> };
  bugsBehavior?: string;
}

/** The team's working days and, from its process, which types are task-level and which fields hold Activity and Remaining Work. */
export async function teamSetup(project: AdoProject, team: AdoTeam): Promise<TeamSetup> {
  return cached(`${project.id}|team|${team.id}|capacity-setup`, { ttl: 6 * HOUR }, async () => {
    const [settings, backlogs] = await Promise.all([
      request<{ workingDays?: unknown; bugsBehavior?: string }>(teamApi(project, team, "work/teamsettings?api-version=7.0")).catch(
        () => ({}) as { workingDays?: unknown; bugsBehavior?: string },
      ),
      request<RawBacklogs>(teamApi(project, team, "work/backlogconfiguration?api-version=7.0")).catch(() => ({}) as RawBacklogs),
    ]);
    const names = (list?: { name?: string }[]) => (list || []).map((type) => String(type.name || "")).filter(Boolean);
    const bugsBehavior = String(settings.bugsBehavior || backlogs.bugsBehavior || "").toLowerCase();
    const taskTypes = names(backlogs.taskBacklog?.workItemTypes);
    const bugTypes = bugsBehavior === "astasks" ? names(backlogs.bugWorkItems?.workItemTypes) : [];
    const fields = backlogs.backlogFields?.typeFields || {};
    return {
      workingDays: weekdayNumbers(settings.workingDays),
      taskTypes: [...new Set([...(taskTypes.length ? taskTypes : ["Task"]), ...bugTypes])],
      activityField: fields.Activity || ACTIVITY,
      remainingField: fields.RemainingWork || REMAINING_WORK,
    };
  });
}
