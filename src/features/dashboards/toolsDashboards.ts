// What add_to_dashboard runs once the person approves it.
import type { WidgetConfig, WidgetKind } from "../boards/widgets";
import { cleanPin, newId, pinToBoard } from "../boards/boards";
import { findTeam, optionalString, ToolArgs, ToolContext, ToolModule } from "../../assistant/toolkit";
import { addWidgets, createDashboard, dashboardUrl, listTeamDashboards } from "../../platform/ado/dashboards";
import { ADD_TO_DASHBOARD, DASHBOARD_TOOLS, DASHBOARD_WIDGETS } from "./definitions";
import { strideWidget } from "./catalog";
import { buildSprintReview, partAvailable, REVIEW_PARTS } from "./sprintReview";
import { dt } from "./text";

const CHART_BOARD = "Dashboard charts";

async function widgetFor(ctx: ToolContext, args: ToolArgs, kind: (typeof DASHBOARD_WIDGETS)[number], teamId: string) {
  const title = optionalString(args.title);
  if (kind === "chart") {
    const tool = optionalString(args.chartTool) || "";
    const chartArgs = args.chartArgs && typeof args.chartArgs === "object" ? (args.chartArgs as Record<string, unknown>) : {};
    const name = title || tool;
    const pin = cleanPin({ id: newId(), tool, args: chartArgs, title: name, pinnedBy: ctx.userName, pinnedAt: new Date().toISOString() });
    if (!pin) throw new Error(`${tool || "That chart"} can't go on a dashboard. Use one of the chart tools listed for add_to_dashboard.`);
    const board = await pinToBoard(ctx.project.id, CHART_BOARD, pin);
    const kept = board.pins.find((item) => item.tool === pin.tool && JSON.stringify(item.args) === JSON.stringify(pin.args)) || pin;
    return strideWidget("visual", name, { boardId: board.id, pinId: kept.id });
  }
  const names: Record<Exclude<typeof kind, "chart" | "sprintReview">, string> = {
    sprint: dt("widgetSprint"),
    goal: dt("widgetGoal"),
    capacity: dt("widgetCapacity"),
    maturity: dt("widgetMaturity"),
    realtime: dt("widgetRealtime"),
  };
  const key = kind as keyof typeof names;
  const configs: Record<keyof typeof names, WidgetConfig> = {
    sprint: {},
    goal: {},
    capacity: { teams: [teamId], sprint: "current" },
    maturity: { team: teamId },
    realtime: {},
  };
  return strideWidget(key as WidgetKind, title || names[key], configs[key]);
}

async function addToDashboard(ctx: ToolContext, args: ToolArgs) {
  const kind = String(args.widget || "") as (typeof DASHBOARD_WIDGETS)[number];
  if (!DASHBOARD_WIDGETS.includes(kind)) throw new Error(`widget must be one of ${DASHBOARD_WIDGETS.join(", ")}.`);
  if (ctx.features && ctx.features.dashboards === false) throw new Error(dt("off"));
  const project = ctx.project;
  const team = await findTeam(project, args.team);
  if (kind === "sprintReview") {
    const parts = ctx.features ? REVIEW_PARTS.filter((part) => partAvailable(part, ctx.features!)) : [...REVIEW_PARTS];
    const result = await buildSprintReview(project, team, parts, ctx.userName);
    return {
      team: team.name,
      created: result.created,
      widgets: result.added,
      message: result.created ? dt("reviewDone", { team: team.name, count: result.added }) : dt("reviewExists", { team: team.name }),
      url: dashboardUrl(project, result.dashboardId),
    };
  }
  const widget = await widgetFor(ctx, args, kind, team.id);
  const wanted = optionalString(args.dashboard);
  const dashboards = await listTeamDashboards(project, team);
  let target = wanted ? dashboards.find((item) => item.name.toLowerCase() === wanted.toLowerCase()) : dashboards[0];
  const created = !target;
  if (!target) target = await createDashboard(project, team, wanted || "StrideAI");
  await addWidgets(project, team, target.id, [widget]);
  return { team: team.name, dashboard: target.name, createdDashboard: created, widget: widget.name, url: dashboardUrl(project, target.id) };
}

export const dashboardToolRunner: ToolModule = {
  tools: DASHBOARD_TOOLS,
  writeTools: { [ADD_TO_DASHBOARD]: "planning" },
  label: () => undefined,
  run: async (ctx, name, args) => {
    if (name !== ADD_TO_DASHBOARD) throw new Error(`Unknown tool ${name}.`);
    return addToDashboard(ctx, args);
  },
};
