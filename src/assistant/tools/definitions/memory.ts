// What the model sees of these tools (definitions, labels, which of them change Azure DevOps) loads with the page;
// the code that runs them (../memory.ts) loads the first time one of them runs.
import { defineTool, ToolDefinition } from "../../chatClient";
import { lazyToolModule } from "../../lazyModule";
import type { ToolModule } from "../../toolkit";
import { t } from "../../../i18n";

export const MEMORY_TOOLS: ToolDefinition[] = [
  defineTool(
    "remember",
    "Save a short note for future conversations in this project, such as a team convention, which repository holds which product area, how the team uses a custom field, or a user preference. Saved on this browser; no approval needed.",
    {
      note: { type: "string", description: "One or two sentences, in English" },
      topic: { type: "string", description: "Short label, for example Repositories, Conventions, Preferences" },
      replaces: { type: "string", description: "ID of an existing note that this note updates" },
    },
    ["note"],
  ),
  defineTool(
    "forget",
    "Delete a saved note that is wrong or out of date, or when the user asks.",
    {
      id: { type: "string", description: "Note ID" },
    },
    ["id"],
  ),
  defineTool(
    "refresh_project_data",
    "Reload cached project data (work item types, states, fields, teams, sprints, repositories) from Azure DevOps. Use when the project knowledge looks out of date or the user says something changed.",
    {
      scope: { type: "string", enum: ["all", "process", "teams", "repositories"], description: "What to reload. Defaults to all." },
    },
  ),
];

export function memoryToolLabel(name: string): string | undefined {
  switch (name) {
    case "remember":
      return t("toolRemember");
    case "forget":
      return t("toolForget");
    case "refresh_project_data":
      return t("toolRefresh");
    default:
      return undefined;
  }
}

export const DEFINITIONS: Omit<ToolModule, "run"> = {
  tools: MEMORY_TOOLS,
  label: memoryToolLabel,
};

export const memoryTools: ToolModule = lazyToolModule(
  DEFINITIONS,
  async () => (await import(/* webpackChunkName: "core-tools" */ "../memory")).memoryTools,
);
