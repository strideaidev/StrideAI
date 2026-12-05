// What the model sees of these tools (definitions, labels, which of them change Azure DevOps) loads with the page;
// the code that runs them (../sprints.ts) loads the first time one of them runs.
import { defineTool, ToolDefinition } from "../../chatClient";
import { lazyToolModule } from "../../lazyModule";
import type { ToolArgs, ToolModule } from "../../toolkit";
import { t } from "../../../i18n";

export const SPRINT_TOOLS: ToolDefinition[] = [
  defineTool("list_team_work_items", "List recently changed open work items in a team's area paths, for triage or stand-ups.", {
    team: { type: "string", description: "Team name. Defaults to the current team." },
  }),
  defineTool(
    "list_iterations",
    "List a team's sprints (iterations) with exact paths and dates, and identify the current, previous, and next sprint.",
    {
      team: { type: "string", description: "Team name. Defaults to the current team." },
    },
  ),
  defineTool("list_teams", "List the teams in this project. With team, also list that team's members.", {
    team: { type: "string", description: "Team name to include members for" },
  }),
  defineTool(
    "find_people",
    "Find people anywhere in the organization by name or email, for example to assign work to someone outside the team. Returns names and emails to put in an identity field.",
    { text: { type: "string", description: "The first letters of a name, a full name, or an email" } },
    ["text"],
  ),
  defineTool(
    "get_group_members",
    "List who is in a security group or team, such as Project Administrators, Contributors, or a release approvers group. Groups inside the group are listed, not opened.",
    { group: { type: "string", description: "Group name, for example Project Administrators or [Project]\\Readers" } },
    ["group"],
  ),
  defineTool(
    "get_team_capacity",
    "Get a team's sprint capacity from Azure Boards: hours per day per person and activity, days off, working days, and total and remaining capacity in hours.",
    {
      team: { type: "string", description: "Team name. Defaults to the current team." },
      sprint: { type: "string", description: "Sprint name or path, or current, previous, or next. Defaults to current." },
    },
  ),
  defineTool(
    "create_sprint",
    "Create a sprint (iteration) with dates and add it to a team. The user must approve it.",
    {
      name: { type: "string", description: "Sprint name, for example Sprint 14" },
      startDate: { type: "string", description: "YYYY-MM-DD" },
      finishDate: { type: "string", description: "YYYY-MM-DD" },
      team: { type: "string", description: "Team to add the sprint to. Defaults to the current team." },
      parentPath: { type: "string", description: "Optional parent iteration path, for example Project\\Release 2" },
    },
    ["name", "startDate", "finishDate"],
  ),
  defineTool(
    "get_sprint_report",
    "Sprint health and daily stand-up report for a team's sprint: progress by state category, story points, remaining work against capacity per person, blocked, stale, unassigned, and unestimated items, and what was completed, started, or added since the previous working day.",
    {
      team: { type: "string", description: "Team name. Defaults to the current team." },
      sprint: { type: "string", description: "Sprint name or path, or current, previous, or next. Defaults to current." },
      mode: {
        type: "string",
        enum: ["health", "standup"],
        description: "health for sprint status and risks (default), standup for a daily stand-up",
      },
    },
  ),
];

export function sprintToolLabel(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "list_team_work_items":
      return str("team") ? t("toolLoadedRecentFor", { team: str("team") }) : t("toolLoadedRecent");
    case "list_iterations":
      return t("toolListIterations");
    case "list_teams":
      return t("toolListTeams");
    case "find_people":
      return t("toolFindPeople", { text: str("text") || "–" });
    case "get_group_members":
      return t("toolGroupMembers", { group: str("group") || "–" });
    case "get_team_capacity":
      return t("toolTeamCapacity", { team: str("team") || "–", sprint: str("sprint") || "current" });
    case "create_sprint":
      return t("toolCreateSprint", { name: str("name") });
    case "get_sprint_report":
      return t(args.mode === "standup" ? "toolStandup" : "toolSprintReport", { sprint: str("sprint") || t("cardCurrent").toLowerCase() });
    default:
      return undefined;
  }
}

export const DEFINITIONS: Omit<ToolModule, "run"> = {
  tools: SPRINT_TOOLS,
  writeTools: { create_sprint: "planning" },
  label: sprintToolLabel,
};

export const sprintTools: ToolModule = lazyToolModule(
  DEFINITIONS,
  async () => (await import(/* webpackChunkName: "core-tools" */ "../sprints")).sprintTools,
);
