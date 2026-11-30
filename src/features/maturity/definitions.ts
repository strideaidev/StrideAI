// The maturity score as the model sees it: one read-only tool. The measuring code and the card load only when it runs.
import { defineTool } from "../../assistant/chatClient";
import type { ToolDefinition } from "../../assistant/chatClient";
import { optionalString } from "../../assistant/toolkit";
import type { ToolArgs, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import type { MaturityUnit } from "./loadMaturity";

export const GET_MATURITY = "get_maturity";

export const MATURITY_TOOLS: ToolDefinition[] = [
  defineTool(
    GET_MATURITY,
    "The maturity score of the project or one unit of it (a team, an area path, or a tag for a product), from the last 90 days: Backlog (acceptance criteria, estimates, old items), Flow (cycle time, throughput stability, work in progress per person), Predictability (done against planned over the team's last three sprints), Quality (bugs closed against created, closed stories with test cases), Delivery (deployments per week, change failure rate and time to restore of the chosen deployment pipeline) and Code review (time to complete pull requests, approved by someone else). Each 0 to 100 and a level from 1 to 5, with the trend from earlier months. Give at most one of team, areaPath or tag; none means the whole project. Read only; don't repeat the card in text.",
    {
      team: { type: "string", description: "A team: its area paths are the unit, and its sprints give Predictability." },
      areaPath: { type: "string", description: "An area path such as Shop\\Payments; everything under it." },
      tag: { type: "string", description: "A tag that marks a product or unit." },
      pipeline: { type: "string", description: "The pipeline whose runs are the deployments, for Delivery." },
    },
  ),
];

export function unitFromArgs(args: ToolArgs): MaturityUnit {
  const team = optionalString(args.team);
  const path = optionalString(args.areaPath);
  const tag = optionalString(args.tag);
  if ([team, path, tag].filter(Boolean).length > 1) throw new Error("Give only one of team, areaPath or tag.");
  return team ? { kind: "team", team } : path ? { kind: "area", path } : tag ? { kind: "tag", tag } : { kind: "project" };
}

export const maturityTools: ToolModule = {
  tools: MATURITY_TOOLS,
  label: (name, args) =>
    name === GET_MATURITY
      ? t("matTool", { unit: optionalString(args.team) || optionalString(args.areaPath) || optionalString(args.tag) || t("matProject") })
      : undefined,
  run: async (ctx, name, args) => {
    if (name !== GET_MATURITY) throw new Error(`Unknown tool ${name}.`);
    if (ctx.features && ctx.features.maturity === false)
      throw new Error("The maturity score is turned off for this project in Settings > Features.");
    const { loadMaturity } = await import(/* webpackChunkName: "maturity-data" */ "./loadMaturity");
    return loadMaturity(ctx.project, unitFromArgs(args), optionalString(args.pipeline));
  },
};
