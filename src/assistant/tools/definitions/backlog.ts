// What the model sees of these tools (definitions, labels, which of them change Azure DevOps) loads with the page;
// the code that runs them (../backlog.ts) loads the first time one of them runs.
import { defineTool, ToolDefinition } from "../../chatClient";
import { lazyToolModule } from "../../lazyModule";
import type { ToolArgs, ToolModule } from "../../toolkit";
import { t } from "../../../i18n";

export const team = { type: "string", description: "Team name. Defaults to the current team." };

export const TOOLS: ToolDefinition[] = [
  defineTool(
    "get_work_item_history",
    "Change history of a work item: who changed what and when, every state change, and how long the item spent in each state.",
    {
      id: { type: "integer" },
    },
    ["id"],
  ),
  defineTool(
    "check_backlog_quality",
    "Check work items for refinement problems: missing description or acceptance criteria, no estimate, too big, vague title, stale, unassigned in the sprint, no parent, and likely duplicates.",
    {
      team,
      scope: {
        type: "string",
        enum: ["backlog", "sprint", "ids", "query"],
        description: "backlog (default: open backlog items of the team), sprint, ids, or query.",
      },
      sprint: { type: "string", description: "For scope sprint: current (default), previous, next, or a sprint name." },
      ids: { type: "array", items: { type: "integer" }, description: "For scope ids: the work items to check." },
      wiql: { type: "string", description: "For scope query: a WIQL query selecting the items." },
    },
  ),
  defineTool(
    "find_similar_work_items",
    "Find existing work items that look like duplicates of a text or of a work item, ranked by similarity.",
    {
      text: { type: "string", description: "Title or short description to compare." },
      id: { type: "integer", description: "Compare with this work item instead of text." },
      type: { type: "string", description: "Only this work item type, for example Bug." },
    },
  ),
  defineTool(
    "get_dependencies",
    "Find predecessor and successor dependencies and flag the risky ones: dependency planned later, not planned, overdue, blocked, or the successor already started. Also marks cross-team links.",
    {
      team: { type: "string", description: "Only dependencies that involve this team's area paths. Defaults to the whole project." },
      ids: { type: "array", items: { type: "integer" }, description: "Only dependencies of these work items." },
    },
  ),
  defineTool(
    "get_flow_metrics",
    "Team flow metrics from completed work: cycle time, lead time, weekly throughput, work in progress, and velocity of past sprints. Optionally a Monte Carlo forecast of when a number of items, or an epic or feature's remaining children, will be done, or how many items will be done by a date.",
    {
      team,
      weeks: { type: "integer", description: "History to analyse, 4 to 52 weeks. Default 12." },
      forecastParentId: { type: "integer", description: "Forecast when the open descendants of this epic or feature will be done." },
      forecastItems: { type: "integer", description: "Forecast when this many items will be done." },
      forecastDate: { type: "string", description: "Forecast how many items will be done by this date (YYYY-MM-DD)." },
    },
  ),
  defineTool(
    "attach_images_to_work_item",
    "Attach the screenshots from the user's latest message to a work item, for example a bug you just created from them. Optionally posts a comment that shows them inline. The user must approve it.",
    {
      id: { type: "integer" },
      comment: { type: "string", description: "Optional Markdown comment to post with the screenshots shown inline." },
    },
    ["id"],
  ),
];

export function label(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "get_work_item_history":
      return t("toolHistory", { id: str("id") });
    case "check_backlog_quality":
      return t("toolBacklogQuality");
    case "find_similar_work_items":
      return t("toolFindSimilar");
    case "get_dependencies":
      return t("toolDependencies");
    case "get_flow_metrics":
      return t("toolFlowMetrics");
    case "attach_images_to_work_item":
      return t("toolAttachImages", { id: str("id") });
    default:
      return undefined;
  }
}

export const DEFINITIONS: Omit<ToolModule, "run"> = {
  tools: TOOLS,
  writeTools: {
    attach_images_to_work_item: "workItemsUpdated",
  },
  label: label,
};

export const backlogTools: ToolModule = lazyToolModule(
  DEFINITIONS,
  async () => (await import(/* webpackChunkName: "core-tools" */ "../backlog")).backlogTools,
);
