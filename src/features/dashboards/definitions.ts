// Add to dashboard as the model sees it: one write tool behind the approval card. The code loads when it first runs.
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { t } from "../../i18n";
import type { ToolModule } from "../../assistant/toolkit";
import { lazyToolModule } from "../../assistant/lazyModule";

export const ADD_TO_DASHBOARD = "add_to_dashboard";
export const DASHBOARD_WIDGETS = ["chart", "sprint", "goal", "capacity", "maturity", "realtime", "sprintReview"] as const;

export const DASHBOARD_TOOLS: ToolDefinition[] = [
  defineTool(
    ADD_TO_DASHBOARD,
    "Put a StrideAI widget on a team's Azure DevOps dashboard, set up, under what is already there. widget chart puts a chart on it: give chartTool (get_burnup, get_cumulative_flow, get_flow_metrics, get_timeline, get_metric_tiles, get_program_board, get_team_plan, get_wsjf, get_pi_objectives, get_risks, get_pi_status, get_security_overview or get_capacity_overview) and the same chartArgs you used to draw it; it is also pinned to the StrideAI board 'Dashboard charts'. sprint, goal, capacity, maturity and realtime add those widgets for the team. sprintReview builds the team's 'Sprint review' dashboard (sprint health, goal, capacity, sprint burnup, cumulative flow, real time, notes) that follows the current sprint, or opens the one it already has. It never changes or removes anything already on a dashboard.",
    {
      widget: { type: "string", enum: [...DASHBOARD_WIDGETS] },
      team: { type: "string", description: "The team whose dashboard gets it. Empty means the current team." },
      dashboard: {
        type: "string",
        description:
          "The dashboard's name. Empty means the team's first dashboard; a name the team doesn't have creates that dashboard. Ignored for sprintReview.",
      },
      chartTool: { type: "string", description: "For widget chart: the chart tool." },
      chartArgs: { type: "object", description: "For widget chart: that tool's arguments." },
      title: { type: "string", description: "The widget's title." },
    },
    ["widget"],
  ),
];

export const dashboardTools: ToolModule = lazyToolModule(
  {
    tools: DASHBOARD_TOOLS,
    writeTools: { [ADD_TO_DASHBOARD]: "planning" },
    label: (name) => (name === ADD_TO_DASHBOARD ? t("toolAddToDashboard") : undefined),
  },
  async () => (await import(/* webpackChunkName: "dashboard-tools" */ "./toolsDashboards")).dashboardToolRunner,
);
