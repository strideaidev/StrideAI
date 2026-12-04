// What the model sees of this feature (tool definitions, labels, which tools change Azure DevOps) loads with the page;
// the code that runs the tools loads the first time one runs.
import { POINT_FIELDS } from "../../assistant/toolkit";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { t } from "../../i18n";
import { DECK_NAMES } from "./poker";
import type { ToolModule } from "../../assistant/toolkit";
import { lazyToolModule } from "../../assistant/lazyModule";
export const MAX_ITEMS = 20;
// agent.ts imports this module, so its exports are only read when a tool runs.
export const estimateFields = () => [...POINT_FIELDS, "Microsoft.VSTS.Scheduling.OriginalEstimate"];

export const POKER_TOOLS: ToolDefinition[] = [
  defineTool(
    "start_planning_poker",
    "Start a planning poker session, or a confidence vote (fist of five), that people in the team join from their own StrideAI. Votes stay sealed until the person who started it reveals them. Before voting, StrideAI flags items that aren't ready and finds similar finished stories with their estimates as reference. For a confidence vote on a sprint or PI plan, use kind confidence with a topic.",
    {
      title: { type: "string", description: "For example Sprint 15 estimation." },
      kind: { type: "string", enum: ["poker", "confidence"] },
      ids: { type: "array", items: { type: "integer" }, description: `For poker: up to ${MAX_ITEMS} work items to estimate, in order.` },
      topic: { type: "string", description: "For a confidence vote: what people vote on, for example Sprint 15 plan." },
      deck: {
        type: "string",
        enum: DECK_NAMES.filter((name) => name !== "confidence"),
        description: "fibonacci (default), tshirt, or powers.",
      },
      field: { type: "string", description: "The estimate field to save agreed values to. Defaults to story points, effort, or size." },
      team: { type: "string", description: "The team that votes; StrideAI shows who hasn't voted yet." },
    },
    ["title"],
  ),
];

export function pokerToolLabel(name: string): string | undefined {
  return name === "start_planning_poker" ? t("toolPoker") : undefined;
}

export const pokerTools: ToolModule = lazyToolModule(
  { tools: POKER_TOOLS, label: pokerToolLabel },
  async () => (await import(/* webpackChunkName: "poker-tools" */ "./toolsPoker")).pokerTools,
);
