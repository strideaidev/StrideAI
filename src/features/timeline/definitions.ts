// What the model sees of this feature (tool definitions, labels, which tools change Azure DevOps) loads with the page;
// the code that runs the tools loads the first time one runs.
import { ToolArgs } from "../../assistant/toolkit";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { t } from "../../i18n";
import type { ToolModule } from "../../assistant/toolkit";
import { lazyToolModule } from "../../assistant/lazyModule";
export const MAX_ITEMS = 300;
export const MAX_ROWS = 150;
export const GROUP_BY = ["hierarchy", "project", "area", "iteration", "assignee", "type", "tag"] as const;
export type GroupBy = (typeof GROUP_BY)[number];

export const TIMELINE_TOOLS: ToolDefinition[] = [
  defineTool(
    "get_timeline",
    "Timeline (Gantt chart) or roadmap of work items: planned dates, progress, predecessor links, the critical path, what is overdue, and what will finish after its target date. Dates come from the mapped start and target fields, then the iteration, then children, predecessors, or remaining work. Use it for Gantt charts, roadmaps, 'where are we on delivery', status per project, and what-if questions such as 'what if #123 slips two weeks'. Give rootId for an epic or feature with everything below it, or a flat WIQL query or ids.",
    {
      rootId: { type: "integer", description: "An epic, feature, or other parent; everything below it is included." },
      wiql: { type: "string", description: "A flat WIQL query: SELECT [System.Id] FROM WorkItems WHERE ..." },
      ids: { type: "array", items: { type: "integer" } },
      includeChildren: { type: "boolean", description: "Also include everything below the selected items. Default true." },
      groupBy: {
        type: "string",
        enum: [...GROUP_BY],
        description:
          "Rows grouped by parent (hierarchy, the default) or by a field. 'project' uses the mapped Project field and gives a status per project.",
      },
      includeDone: { type: "boolean", description: "Include finished items. Default true." },
      whatIf: {
        type: "array",
        description: "Move the planned dates of some items by whole days to see what else moves. Nothing is saved.",
        items: {
          type: "object",
          properties: { id: { type: "integer" }, days: { type: "integer", description: "Positive delays, negative pulls in." } },
          required: ["id", "days"],
          additionalProperties: false,
        },
      },
      title: { type: "string", description: "Short chart title." },
    },
  ),
  defineTool(
    "reschedule_work_items",
    "Change the start and target dates of work items, for example after the user moved bars on a timeline or accepted a what-if. Uses the mapped start and target date fields. Up to 50 items. The user must approve it.",
    {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "integer" },
            start: { type: "string", description: "YYYY-MM-DD" },
            target: { type: "string", description: "YYYY-MM-DD" },
          },
          required: ["id"],
          additionalProperties: false,
        },
      },
      summary: { type: "string", description: "One line shown to the user." },
    },
    ["items"],
  ),
];

export function timelineToolLabel(name: string, args: ToolArgs): string | undefined {
  switch (name) {
    case "get_timeline":
      return t("toolTimeline");
    case "reschedule_work_items":
      return t("toolReschedule", { count: Array.isArray(args.items) ? args.items.length : 0 });
    default:
      return undefined;
  }
}

export const timelineTools: ToolModule = lazyToolModule(
  { tools: TIMELINE_TOOLS, writeTools: { reschedule_work_items: "workItemsUpdated" }, label: timelineToolLabel },
  async () => (await import(/* webpackChunkName: "timeline-tools" */ "./toolsTimeline")).timelineTools,
);
