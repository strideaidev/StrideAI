// What create_alert and list_alerts run.
import { findTeam, optionalString, requireId, ToolArgs, ToolContext, ToolModule } from "../../assistant/toolkit";
import { listMyAlerts } from "../../platform/ado/notifications";
import { addAlert, followBelow } from "./alerts";
import { ALERT_TOOLS, CREATE_ALERT, LIST_ALERTS } from "./definitions";
import { at } from "./text";

async function createAlertTool(ctx: ToolContext, args: ToolArgs) {
  if (ctx.features && ctx.features.alerts === false) throw new Error(at("off"));
  const project = ctx.project;
  const kind = String(args.kind || "");
  if (kind === "follow") {
    const id = requireId(args.id);
    const result = await followBelow(project, id);
    return { followed: result.followed, leftOut: result.more, message: at("followDone", { count: result.followed }) };
  }
  if (kind === "pipeline") {
    const pipeline = optionalString(args.pipeline);
    if (!pipeline) throw new Error("Give the pipeline's name.");
    const alert = await addAlert(project, { kind, pipeline });
    return { created: alert.title, message: at("created") };
  }
  const team = await findTeam(project, args.team);
  if (kind === "state") {
    const state = optionalString(args.state);
    if (!state) throw new Error("Give the state, for example Blocked.");
    const alert = await addAlert(project, { kind, team, state });
    return { created: alert.title, message: at("created") };
  }
  if (kind === "bug") {
    const priority = Number(args.priority);
    const alert = await addAlert(project, { kind, team, ...(Number.isInteger(priority) && priority > 0 ? { priority } : {}) });
    return { created: alert.title, message: at("created") };
  }
  throw new Error("kind must be state, bug, pipeline or follow.");
}

export const alertToolRunner: ToolModule = {
  tools: ALERT_TOOLS,
  writeTools: { [CREATE_ALERT]: "planning" },
  label: () => undefined,
  run: async (ctx, name, args) => {
    if (name === CREATE_ALERT) return createAlertTool(ctx, args);
    if (name === LIST_ALERTS) {
      if (ctx.features && ctx.features.alerts === false) throw new Error(at("off"));
      const alerts = await listMyAlerts(ctx.project);
      return {
        alerts: alerts.map((alert) => ({ title: alert.title, on: alert.enabled, follow: alert.follow })),
        manage: "Settings > Alerts",
      };
    }
    throw new Error(`Unknown tool ${name}.`);
  },
};
