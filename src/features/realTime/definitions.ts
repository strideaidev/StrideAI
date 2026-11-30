// Real time as the model sees it: one read-only tool. The calculation and the card load only when it runs.
import { defineTool } from "../../assistant/chatClient";
import type { ToolDefinition } from "../../assistant/chatClient";
import type { ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";

export const GET_REAL_TIME = "get_real_time";

export const REAL_TIME_TOOLS: ToolDefinition[] = [
  defineTool(
    GET_REAL_TIME,
    "How long work really took, from when things happened rather than from estimates: working hours in each phase (Working, In review while a linked pull request is open, Waiting for deploy from merge to the linked build, Testing in resolved states, Waiting when moved back, Blocked), counted only on the team's working days and hours, with focus-adjusted working time when a person had several items in progress at once. Give id for a story or bug, or a Feature or Epic (measured through the stories and bugs below it); or leave id out for a team's sprint. Per-person totals are shown to project administrators only. Use it for real time, time spent, where time goes, how long something took, or estimate against real. Read only; don't repeat the card in text.",
    {
      id: { type: "integer", description: "The work item to measure. Leave out for a sprint." },
      team: { type: "string", description: "The team, for a sprint and for its working days. Empty means the current team." },
      sprint: { type: "string", description: "For a sprint: 'current' (default), a sprint name or path." },
    },
  ),
];

export const realTimeTools: ToolModule = {
  tools: REAL_TIME_TOOLS,
  label: (name, args) =>
    name === GET_REAL_TIME
      ? args.id !== undefined && args.id !== null && args.id !== ""
        ? t("rtimeTool", { id: String(args.id) })
        : t("rtimeToolSprint")
      : undefined,
  run: async (ctx, name, args) => {
    if (name !== GET_REAL_TIME) throw new Error(`Unknown tool ${name}.`);
    return (await import(/* webpackChunkName: "real-time" */ "./loadRealTime")).getRealTime(ctx, args);
  },
};
