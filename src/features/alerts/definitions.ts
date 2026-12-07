// Notify me as the model sees it: create_alert (behind the approval card) and list_alerts. The code loads when one runs.
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { t } from "../../i18n";
import type { ToolModule } from "../../assistant/toolkit";
import { lazyToolModule } from "../../assistant/lazyModule";

export const CREATE_ALERT = "create_alert";
export const LIST_ALERTS = "list_alerts";

export const ALERT_TOOLS: ToolDefinition[] = [
  defineTool(
    CREATE_ALERT,
    "Set up an email alert for the signed-in person; Azure DevOps sends the emails and skips the person's own changes. kind state: an item in the team moves to the given state (for example Blocked, Resolved or Done). kind bug: a new bug lands in the team's area, optionally only priority 1 to 4. kind pipeline: the named pipeline fails. kind follow: follow the work item id and everything below it (up to 50 items), like its Follow button. The person manages them in Settings > Alerts.",
    {
      kind: { type: "string", enum: ["state", "bug", "pipeline", "follow"] },
      team: { type: "string", description: "For state and bug: the team. Empty means the current team." },
      state: { type: "string", description: "For state: the state name." },
      priority: { type: "integer", description: "For bug: only this priority (1 to 4)." },
      pipeline: { type: "string", description: "For pipeline: the pipeline's name." },
      id: { type: "integer", description: "For follow: the work item." },
    },
    ["kind"],
  ),
  defineTool(LIST_ALERTS, "The email alerts StrideAI set up for the signed-in person, with whether each is on. Read only."),
];

export const alertTools: ToolModule = lazyToolModule(
  {
    tools: ALERT_TOOLS,
    writeTools: { [CREATE_ALERT]: "planning" },
    label: (name) => (name === CREATE_ALERT ? t("toolCreateAlert") : name === LIST_ALERTS ? t("toolListAlerts") : undefined),
  },
  async () => (await import(/* webpackChunkName: "alert-tools" */ "./toolsAlerts")).alertToolRunner,
);
