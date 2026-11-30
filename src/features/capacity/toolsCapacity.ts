// The chat tool for the capacity overview, so a manager can ask "who is over capacity across my teams?". Read only and
// without a model call of its own; the loader is fetched the first time someone asks.
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { AgentContext, findTeam, optionalString, ToolArgs, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { AdoTeam, listMyTeams, listProjectTeams } from "../../platform/ado";
import { CAPACITY_VIEWS } from "./capacityExport";

export const CAPACITY_TOOL = "get_capacity_overview";

const CAPACITY_TOOLS: ToolDefinition[] = [
  defineTool(
    CAPACITY_TOOL,
    "Sprint capacity of one or more teams: remaining work against the capacity left from Azure Boards (Sprints > Capacity), per team, per person (one row per person across teams) and per Activity, with green and red bars. Use it for capacity and load questions across several teams or people, such as 'who is over capacity across my teams' or 'capacity of Alpha and Beta by activity'. Read only.",
    {
      teams: {
        type: "array",
        items: { type: "string" },
        description: "Team names. Empty means the current team, unless myTeams or allTeams is set.",
      },
      myTeams: { type: "boolean", description: "The teams the user belongs to." },
      allTeams: { type: "boolean", description: "Every team in the project (up to 30)." },
      sprint: {
        type: "string",
        description:
          "'current' (default, each team's own current sprint), a date YYYY-MM-DD (the sprint each team has on that day), or a sprint path or name.",
      },
      view: { type: "string", enum: [...CAPACITY_VIEWS], description: "How the card opens: by team (default), person or activity." },
      onlyOver: { type: "boolean", description: "Only rows over capacity." },
    },
  ),
];

export const capacityTools: ToolModule = {
  tools: CAPACITY_TOOLS,
  label: (name, args) =>
    name === CAPACITY_TOOL ? t("toolCapacityOverview", { count: Array.isArray(args.teams) ? args.teams.length || 1 : 1 }) : undefined,
  run: (ctx, name, args) => (name === CAPACITY_TOOL ? capacityOverview(ctx, args) : Promise.resolve(undefined)),
};

async function capacityOverview(ctx: AgentContext, args: ToolArgs) {
  if (ctx.features && ctx.features.capacity === false)
    throw new Error("The capacity overview is turned off for this project in Settings > Features.");
  const { loadCapacityOverview, parseSprintChoice, MAX_TEAMS } = await import(/* webpackChunkName: "capacity-data" */ "./loadCapacity");
  let teams: AdoTeam[];
  if (args.allTeams === true) teams = await listProjectTeams(ctx.project);
  else if (args.myTeams === true) teams = await listMyTeams(ctx.project);
  else {
    const names = (Array.isArray(args.teams) ? args.teams : [])
      .map((name) => optionalString(name))
      .filter((name): name is string => !!name);
    teams = names.length
      ? await Promise.all(names.slice(0, MAX_TEAMS).map((name) => findTeam(ctx.project, name)))
      : [await findTeam(ctx.project, undefined)];
  }
  if (!teams.length) throw new Error("No teams were found.");
  const overview = await loadCapacityOverview(ctx.project, teams, parseSprintChoice(args.sprint));
  const view = CAPACITY_VIEWS.find((option) => option === args.view) || (teams.length > 1 ? "team" : "person");
  return {
    view,
    onlyOver: args.onlyOver === true || undefined,
    ...overview,
    // The card and the model need the rows, not every work item behind them.
    teams: overview.teams.map(({ items: _items, ...team }) => team),
    truncatedTeams: teams.length > MAX_TEAMS ? teams.length - MAX_TEAMS : undefined,
  };
}
