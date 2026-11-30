// What the model sees of this feature (tool definitions, labels, which tools change Azure DevOps) loads with the page;
// the code that runs the tools loads the first time one runs.
import { optionalString, requireString, ToolArgs } from "../../assistant/toolkit";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { t } from "../../i18n";
import { piSprints, validIterationName } from "./safe";
import type { ToolModule } from "../../assistant/toolkit";
import { lazyToolModule } from "../../assistant/lazyModule";
export const MAX_TEAMS = 12;
export const MAX_FEATURES = 200;
export const MAX_STORIES = 1500;
export const piArg = {
  type: "string",
  description: "The Planning Interval (PI): current (default), next, previous, or its name or path, for example PI 26.4.",
};
export const teamsArg = {
  type: "array",
  items: { type: "string" },
  description: `Teams of the train, up to ${MAX_TEAMS}. Defaults to the teams that follow the PI's sprints.`,
};

export const SAFE_TOOLS: ToolDefinition[] = [
  defineTool(
    "get_program_board",
    "SAFe program board for a Planning Interval (PI): each team's features by sprint, with the dependencies between them rated healthy, at risk (planned in the same sprint), or critical (the feature that is needed is planned later or not in the PI). Use it for PI planning, the train's plan, and cross-team dependencies.",
    {
      pi: piArg,
      teams: teamsArg,
      types: { type: "array", items: { type: "string" }, description: "Work item types on the board. Default Feature." },
    },
  ),
  defineTool(
    "get_team_plan",
    "A team's plan for a Planning Interval: its features with their stories in each sprint, and each sprint's load against the team's recent velocity and its capacity. Use it for team PI planning and 'are we overcommitted?'.",
    {
      team: { type: "string", description: "Team name. Defaults to the current team." },
      pi: piArg,
    },
  ),
  defineTool(
    "get_wsjf",
    "Rank epics or features by WSJF (Weighted Shortest Job First): (business value + time criticality + risk reduction or opportunity enablement) / job size, from the fields in Field mapping. Lists the items that miss a value. Use it for portfolio and backlog prioritization.",
    {
      ids: { type: "array", items: { type: "integer" }, description: "Items to rank. Defaults to the open items of the given types." },
      wiql: { type: "string", description: "A flat WIQL query that selects the items to rank." },
      types: { type: "array", items: { type: "string" }, description: "Work item types to rank. Default Epic and Feature." },
      top: { type: "integer", description: "How many items to show, up to 100. Default 50." },
    },
  ),
  defineTool(
    "get_pi_objectives",
    "PI objectives per team for a Planning Interval: committed and uncommitted objectives, planned and actual business value, and predictability (actual value against the planned value of the committed objectives). Objectives are work items of an Objective type, or tagged 'PI Objective', in the PI's iterations; a tag 'Uncommitted' marks uncommitted ones.",
    {
      pi: piArg,
      teams: teamsArg,
    },
  ),
  defineTool(
    "get_risks",
    "ROAM risk board: risks (Risk or Impediment work items, or items tagged Risk) by ROAM status (resolved, owned, accepted, mitigated, or not ROAMed yet), with probability, impact, and an exposure matrix. Defaults to the current PI's risks.",
    {
      pi: piArg,
      teams: teamsArg,
      allOpen: { type: "boolean", description: "All open risks in the project instead of one PI's." },
    },
  ),
  defineTool(
    "get_pi_status",
    "One answer to 'will we make the PI?': the PI's scope burnup with a forecast against the PI's end, features done, committed objectives, risks, and critical dependencies, with a verdict (on track, at risk, or off track) and the reasons.",
    {
      pi: piArg,
      teams: teamsArg,
    },
  ),
  defineTool(
    "create_pi",
    "Create a Planning Interval: a parent iteration with its sprints and an optional Innovation and Planning (IP) sprint at the end, and add the sprints to teams. The user must approve it.",
    {
      name: { type: "string", description: "For example PI 26.4." },
      startDate: { type: "string", description: "YYYY-MM-DD, usually a Monday." },
      sprints: { type: "integer", description: "Development sprints, 1 to 12. Default 4." },
      sprintWeeks: { type: "integer", description: "Weeks per sprint, 1 to 4. Default 2." },
      ipSprint: { type: "boolean", description: "Add an Innovation and Planning sprint at the end. Default true." },
      parentPath: { type: "string", description: "Parent iteration path. Defaults to the project's root iteration." },
      teams: { type: "array", items: { type: "string" }, description: "Teams that follow the new sprints." },
    },
    ["name", "startDate"],
  ),
];

export function safeToolLabel(name: string, args: ToolArgs): string | undefined {
  switch (name) {
    case "get_program_board":
      return t("toolProgramBoard");
    case "get_team_plan":
      return t("toolTeamPlan", { team: optionalString(args.team) || "–" });
    case "get_wsjf":
      return t("toolWsjf");
    case "get_pi_objectives":
      return t("toolPiObjectives");
    case "get_risks":
      return t("toolRisks");
    case "get_pi_status":
      return t("toolPiStatus");
    case "create_pi":
      return t("toolCreatePi", { name: optionalString(args.name) || "" });
    default:
      return undefined;
  }
}
export const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
/** The PI create_pi would make, for the approval card and the tool. */
export function plannedPi(args: ToolArgs): { name: string; start: string; finish: string; sprints: ReturnType<typeof piSprints> } {
  const name = requireString(args.name, "name").trim();
  if (!validIterationName(name)) throw new Error(`'${name}' can't be used as an iteration name.`);
  const start = requireString(args.startDate, "startDate");
  if (!isDay(start)) throw new Error(`'${start}' is not a date in YYYY-MM-DD format.`);
  const count = typeof args.sprints === "number" ? Math.floor(args.sprints) : 4;
  const weeks = typeof args.sprintWeeks === "number" ? Math.floor(args.sprintWeeks) : 2;
  if (count < 1 || count > 12) throw new Error("A PI has 1 to 12 sprints.");
  if (weeks < 1 || weeks > 4) throw new Error("Sprints are 1 to 4 weeks long.");
  const sprints = piSprints(name, start, count, weeks, args.ipSprint !== false);
  return { name, start, finish: sprints[sprints.length - 1].finish as string, sprints };
}

export const safeTools: ToolModule = lazyToolModule(
  { tools: SAFE_TOOLS, writeTools: { create_pi: "planning" }, label: safeToolLabel },
  async () => (await import(/* webpackChunkName: "safe-tools" */ "./toolsSafe")).safeTools,
);
