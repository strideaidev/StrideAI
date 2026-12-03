// What the model sees of this feature (tool definitions, labels, which tools change Azure DevOps) loads with the page;
// the code that runs the tools loads the first time one runs.
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { t } from "../../i18n";
import type { ToolModule } from "../../assistant/toolkit";
import { lazyToolModule } from "../../assistant/lazyModule";
export const AGGREGATES = ["count", "sum", "average", "median", "min", "max", "cycleTime", "leadTime"] as const;
export type Aggregate = (typeof AGGREGATES)[number];
export const MAX_TILES = 8;
export const MAX_QUERIES = 4;
export const MAX_FIELD_ITEMS = 4000;
export const MAX_SNAPSHOT_ITEMS = 1500;
export const COMPARE = ["none", "lastWeek", "lastSprint", "lastMonth"] as const;
export const FORMATS = ["number", "percent", "days", "hours", "points", "currency"] as const;
export const team = {
  type: "string",
  description: "Team name, for team macros such as @CurrentIteration and for the sprint to compare with. Defaults to the current team.",
};
export const query = {
  wiql: { type: "string", description: "A flat WIQL query: SELECT [System.Id] FROM WorkItems WHERE ..." },
  savedQuery: { type: "string", description: "Name, path, or ID of a saved query to use instead of wiql." },
};

export const METRIC_TOOLS: ToolDefinition[] = [
  defineTool(
    "get_metric_tiles",
    "Metric tiles (KPIs): numbers calculated from one or more work item queries, with formulas across queries (for example bugs / stories, % done, points per person), color rules (for example red above 5), and a trend against last week, the start of the sprint, or last month. Use it for KPIs, 'as a tile', counts and sums of a field, and lead or cycle time of a query.",
    {
      tiles: {
        type: "array",
        description: `1 to ${MAX_TILES} tiles.`,
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            queries: {
              type: "array",
              description: `1 to ${MAX_QUERIES} queries, each with a short name used in the formula.`,
              items: {
                type: "object",
                properties: {
                  name: { type: "string", description: "A short name such as bugs or stories: letters, digits, and _ only." },
                  ...query,
                  aggregate: {
                    type: "string",
                    enum: [...AGGREGATES],
                    description:
                      "count (default), sum, average, median, min, or max of a number field, or the median cycleTime or leadTime in days of the finished items.",
                  },
                  field: {
                    type: "string",
                    description:
                      "Reference name of the number field for sum, average, median, min, or max, for example Microsoft.VSTS.Scheduling.StoryPoints.",
                  },
                },
                required: ["name"],
                additionalProperties: false,
              },
            },
            formula: {
              type: "string",
              description:
                "Arithmetic on the query names with + - * / and parentheses, for example 'bugs / stories'. Defaults to the first query.",
            },
            format: { type: "string", enum: [...FORMATS], description: "percent shows a ratio as a percentage: 0.25 shows 25%." },
            rules: {
              type: "array",
              description: "Color rules, the first match wins. Compared with the number as shown, for example 25 for 25%.",
              items: {
                type: "object",
                properties: {
                  op: { type: "string", enum: [">", ">=", "<", "<=", "="] },
                  value: { type: "number" },
                  tone: { type: "string", enum: ["good", "warning", "bad"] },
                },
                required: ["op", "value", "tone"],
                additionalProperties: false,
              },
            },
            compare: {
              type: "string",
              enum: [...COMPARE],
              description: "Trend against the value at that time. lastSprint compares with the start of the current sprint.",
            },
            higherIsBetter: {
              type: "boolean",
              description: "Colors the trend: true when up is good, false when down is good. Leave out when neither.",
            },
          },
          required: ["title", "queries"],
          additionalProperties: false,
        },
      },
      team,
    },
    ["tiles"],
  ),
  defineTool(
    "get_burnup",
    "Burnup chart: total scope and finished work over time for an epic, feature, release query, or saved query, with a forecast of the finish date from the recent pace, a range, and how scope growth affects it. Use it for 'will we make it', release progress, and scope creep.",
    {
      rootId: { type: "integer", description: "An epic or feature; its backlog items below it are counted." },
      ...query,
      team,
      weeks: { type: "integer", description: "History to show, 2 to 52 weeks. Default 12." },
      unit: { type: "string", enum: ["items", "points"], description: "Count items (default) or sum story points." },
      targetDate: { type: "string", description: "YYYY-MM-DD; shows how the forecast compares with it." },
      title: { type: "string" },
    },
  ),
  defineTool(
    "get_cumulative_flow",
    "Cumulative flow diagram: how many items were in each state on each day or week, to spot growing work in progress, bottlenecks, and whether work arrives faster than it is finished. Defaults to the team's backlog items.",
    {
      team,
      ...query,
      weeks: { type: "integer", description: "History to show, 1 to 26 weeks. Default 6." },
      title: { type: "string" },
    },
  ),
];

export function metricToolLabel(name: string): string | undefined {
  switch (name) {
    case "get_metric_tiles":
      return t("toolMetricTiles");
    case "get_burnup":
      return t("toolBurnup");
    case "get_cumulative_flow":
      return t("toolCumulativeFlow");
    default:
      return undefined;
  }
}

export const metricTools: ToolModule = lazyToolModule(
  { tools: METRIC_TOOLS, label: metricToolLabel },
  async () => (await import(/* webpackChunkName: "metric-tools" */ "./toolsMetrics")).metricTools,
);
